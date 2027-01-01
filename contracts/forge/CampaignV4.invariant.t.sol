// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {CampaignV4} from "../contracts/CampaignV4.sol";
import {CampaignV4Factory} from "../contracts/CampaignV4Factory.sol";
import {TestUSDC} from "../contracts/testnet/TestUSDC.sol";

/// A wallet that is a contract. It has no key, and accepts what its owner has signed (EIP-1271).
contract ContractWallet {
  address internal immutable owner;

  constructor(address owner_) {
    owner = owner_;
  }

  function isValidSignature(bytes32 hash, bytes calldata sig) external view returns (bytes4) {
    address signer = ecrecover(hash, uint8(sig[64]), bytes32(sig[0:32]), bytes32(sig[32:64]));
    return signer == owner ? bytes4(0x1626ba7e) : bytes4(0);
  }
}

/// Runs the same random actions on two CampaignV4 pools.
///
///   lazy   Plain V4. A share move settles both sides through the moved cohort only, and random
///          partial `settleTo` calls leave accounts at every settle depth.
///   eager  Before every action, every account is settled to the newest cohort. That is how V3
///          moved shares. So both pools must show the same numbers after every step.
///
/// Each action runs on `lazy` first. If there is nothing to do, or `lazy` refuses, the call
/// reverts: then Foundry's table of calls and reverts shows how many actions really happened.
/// If `lazy` accepts but `eager` refuses, or the two move different amounts of USDC, the pools
/// have drifted apart and `diverged` records where (without reverting, so the record stays).
contract CampaignHandler is Test {
  error NothingToDo();
  error RefusedByPool(bytes reason);

  CampaignV4 public lazy;
  CampaignV4 public eager;
  TestUSDC public usdc;
  address public creator;
  address[] public actors;
  mapping(address => uint256) internal keyOf;

  // Money in and out, the same on both pools.
  uint256 public deposited;
  uint256 public refunded;
  uint256 public withdrawn;
  uint256 public returned;
  uint256 public claimed;
  /// Every reward realisation may round one base unit in the holder's favour.
  uint256 public realisations;

  /// Fills of an order that was signed before a payout to its cohort. The old price would be for
  /// shares that have just paid their profit to somebody else.
  uint256 public staleFills;
  uint256 public depositsAfterClose;
  bool public closed;
  bool public diverged;
  string public divergedAt;

  uint256 internal constant MAX_COHORTS = 40;
  uint256 internal constant FAR = 4_000_000_000;
  uint256 internal nextNonce = 1;

  // The last order signed, so later calls can fill the rest of it in parts.
  CampaignV4.Order internal lastOrder;
  bytes internal lastSigLazy;
  bytes internal lastSigEager;
  /// Kept here, and not read from the pool: the pool's own counter is what is being tested.
  bool internal paidSinceSigned;

  constructor() {
    usdc = new TestUSDC();
    CampaignV4Factory factory = new CampaignV4Factory(address(new CampaignV4()));
    factory.setToken(address(usdc), true);

    creator = makeAddr("creator");
    vm.startPrank(creator);
    lazy = CampaignV4(factory.createCampaign(address(usdc)));
    eager = CampaignV4(factory.createCampaign(address(usdc)));
    vm.stopPrank();

    string[4] memory names = ["alice", "bob", "carol", "dave"];
    for (uint256 i; i < names.length; i++) {
      (address who, uint256 key) = makeAddrAndKey(names[i]);
      if (i == 3) who = address(new ContractWallet(who)); // dave signs for a wallet
      actors.push(who);
      keyOf[who] = key;
      _fund(who);
    }
    _fund(creator);
  }

  // ─────────────────────────── actions the fuzzer calls ───────────────────────────

  function deposit(uint256 actorSeed, uint256 amount) external {
    address who = _actor(actorSeed);
    bool wasClosed = lazy.poolClosed();
    bytes memory data = abi.encodeCall(CampaignV4.deposit, (bound(amount, 1, 1e11)));
    (uint256 out, uint256 inflow) = _run(lazy, who, data);
    if (wasClosed) depositsAfterClose++;
    deposited += inflow;
    _mirror(who, data, out, inflow, "deposit");
  }

  function refund(uint256 actorSeed, uint256 amount) external {
    address who = _actor(actorSeed);
    uint256 available = lazy.refundableOf(who);
    if (available == 0) revert NothingToDo();
    bytes memory data = abi.encodeCall(CampaignV4.refund, (bound(amount, 1, available)));
    (uint256 out, uint256 inflow) = _run(lazy, who, data);
    refunded += out;
    _mirror(who, data, out, inflow, "refund");
  }

  function withdraw(uint256 amount) external {
    uint256 pool = lazy.poolTotal();
    if (pool == 0 || lazy.currentCohort() >= MAX_COHORTS) revert NothingToDo();
    uint256 least = (pool + 9_999) / 10_000; // the contract refuses less than 0.01% of the pool
    bytes memory data = abi.encodeCall(CampaignV4.withdraw, (bound(amount, least, pool)));
    (uint256 out, uint256 inflow) = _run(lazy, creator, data);
    withdrawn += out;
    _mirror(creator, data, out, inflow, "withdraw");
  }

  function returnFunds(uint256 cohortSeed, uint256 amount) external {
    uint256 head = lazy.currentCohort();
    if (head == 0) revert NothingToDo();
    uint256 n = 1 + (cohortSeed % head);
    bytes memory data = abi.encodeCall(CampaignV4.returnFunds, (bound(amount, 1, 1e10), n));
    (uint256 out, uint256 inflow) = _run(lazy, creator, data);
    returned += inflow;
    if (n == lastOrder.cohortId) paidSinceSigned = true;
    _mirror(creator, data, out, inflow, "returnFunds");
  }

  function returnFundsToAll(uint256 amount) external {
    bytes memory data = abi.encodeCall(CampaignV4.returnFundsToAll, (bound(amount, 1, 1e10)));
    (uint256 out, uint256 inflow) = _run(lazy, creator, data);
    returned += inflow;
    paidSinceSigned = true;
    _mirror(creator, data, out, inflow, "returnFundsToAll");
  }

  function claim(uint256 actorSeed) external {
    uint256 head = lazy.currentCohort();
    if (head == 0) revert NothingToDo();
    address who = _actor(actorSeed);
    bytes memory data = abi.encodeCall(CampaignV4.claim, (cohortIds()));
    (uint256 out, uint256 inflow) = _run(lazy, who, data);
    claimed += out;
    realisations += head;
    _mirror(who, data, out, inflow, "claim");
  }

  function transfer(uint256 fromSeed, uint256 toSeed, uint256 cohortSeed, uint256 amount) external {
    uint256 head = lazy.currentCohort();
    address from = _actor(fromSeed);
    address to = _actor(toSeed);
    if (head == 0 || from == to) revert NothingToDo();
    uint256 n = 1 + (cohortSeed % head);
    uint256 held = lazy.cohortSharesOf(from, n);
    if (held == 0) revert NothingToDo();
    bytes memory data = abi.encodeCall(CampaignV4.transferShares, (n, to, bound(amount, 1, held)));
    (uint256 out, uint256 inflow) = _run(lazy, from, data);
    realisations += 2;
    _mirror(from, data, out, inflow, "transfer");
  }

  /// A maker signs a new order and a taker fills part or all of it.
  function fill(
    uint256 makerSeed,
    uint256 takerSeed,
    uint256 cohortSeed,
    bool isSell,
    uint256 shares,
    uint256 price,
    uint256 part
  ) external {
    uint256 head = lazy.currentCohort();
    address maker = _actor(makerSeed);
    address taker = _actor(takerSeed);
    if (head == 0 || maker == taker) revert NothingToDo();
    uint256 n = 1 + (cohortSeed % head);
    uint256 held = lazy.cohortSharesOf(isSell ? maker : taker, n);
    if (held == 0) revert NothingToDo();
    uint256 shareAmount = bound(shares, 1, held);
    lastOrder = CampaignV4.Order({
      maker: maker,
      isSell: isSell,
      cohortId: n,
      shareAmount: shareAmount,
      usdcAmount: bound(price, 1, shareAmount * 3),
      nonce: nextNonce++,
      deadline: FAR,
      accRay: lazy.cohortAccRay(n) + lazy.globalAccRay()
    });
    paidSinceSigned = false;
    lastSigLazy = _sign(lazy, lastOrder);
    lastSigEager = _sign(eager, lastOrder);
    _fill(taker, bound(part, 1, shareAmount));
  }

  /// Another taker fills more of the last order.
  function fillAgain(uint256 takerSeed, uint256 part) external {
    CampaignV4.Order memory o = lastOrder;
    address taker = _actor(takerSeed);
    if (o.maker == address(0) || taker == o.maker) revert NothingToDo();
    uint256 left = o.shareAmount - lazy.orderFilled(lazy.hashOrder(o));
    if (left == 0) revert NothingToDo();
    _fill(taker, bound(part, 1, left));
  }

  /// Settles one account part of the way, on `lazy` only. No number may change.
  function settlePartial(uint256 actorSeed, uint256 toCohort) external {
    address who = _actor(actorSeed);
    uint256 to = toCohort % (lazy.currentCohort() + 1);
    if (lazy.settledUpTo(who) >= to) revert NothingToDo();
    lazy.settleTo(who, to);
  }

  function closePool(uint256 seed) external {
    // rare, so that most runs keep taking deposits for a while first
    if (closed || seed % 32 != 0) revert NothingToDo();
    bytes memory data = abi.encodeCall(CampaignV4.closePool, ());
    (uint256 out, uint256 inflow) = _run(lazy, creator, data);
    closed = true;
    _mirror(creator, data, out, inflow, "closePool");
  }

  // ─────────────────────────── end of a run ───────────────────────────

  /// Every believer takes back their whole pool balance, then claims every reward, on both pools.
  function drain() external {
    for (uint256 i; i < actors.length; i++) {
      address who = actors[i];
      uint256 left = lazy.refundableOf(who);
      if (left == 0) continue;
      bytes memory data = abi.encodeCall(CampaignV4.refund, (left));
      (bool ok, uint256 out, uint256 inflow) = _try(lazy, who, data);
      if (!ok) return _drift("drain refund");
      refunded += out;
      _mirror(who, data, out, inflow, "drain refund");
    }
    if (lazy.currentCohort() == 0) return;
    for (uint256 i; i < actors.length; i++) {
      address who = actors[i];
      if (lazy.pendingRewardOf(who, cohortIds()) == 0) continue;
      bytes memory data = abi.encodeCall(CampaignV4.claim, (cohortIds()));
      (bool ok, uint256 out, uint256 inflow) = _try(lazy, who, data);
      if (!ok) continue; // only if the reserve is empty: the test checks that afterwards
      claimed += out;
      _mirror(who, data, out, inflow, "drain claim");
    }
  }

  // ─────────────────────────── helpers ───────────────────────────

  function actorCount() external view returns (uint256) {
    return actors.length;
  }

  function cohortIds() public view returns (uint256[] memory ids) {
    ids = new uint256[](lazy.currentCohort());
    for (uint256 i; i < ids.length; i++) ids[i] = i + 1;
  }

  function _fill(address taker, uint256 part) internal {
    CampaignV4.Order memory o = lastOrder;
    (uint256 out, uint256 inflow) = _run(lazy, taker, abi.encodeCall(CampaignV4.fillOrder, (o, lastSigLazy, part)));
    if (paidSinceSigned) staleFills++;
    realisations += 2;
    _mirror(taker, abi.encodeCall(CampaignV4.fillOrder, (o, lastSigEager, part)), out, inflow, "fill");
  }

  /// Calls `c` as `who`; reverts if the pool refuses. Reports the USDC that left and entered it.
  function _run(CampaignV4 c, address who, bytes memory data) internal returns (uint256 out, uint256 inflow) {
    bool ok;
    (ok, out, inflow) = _try(c, who, data);
    if (!ok) revert RefusedByPool(data);
  }

  function _try(CampaignV4 c, address who, bytes memory data)
    internal
    returns (bool ok, uint256 out, uint256 inflow)
  {
    uint256 before = usdc.balanceOf(address(c));
    vm.prank(who);
    (ok, ) = address(c).call(data);
    uint256 afterwards = usdc.balanceOf(address(c));
    if (afterwards < before) out = before - afterwards;
    else inflow = afterwards - before;
  }

  /// Settles everyone on `eager`, then repeats the call there. It must pass and move the same USDC.
  function _mirror(address who, bytes memory data, uint256 out, uint256 inflow, string memory where) internal {
    uint256 head = eager.currentCohort();
    for (uint256 i; i < actors.length; i++) eager.settleTo(actors[i], head);
    (bool ok, uint256 o, uint256 i2) = _try(eager, who, data);
    if (!ok || o != out || i2 != inflow) _drift(where);
  }

  function _drift(string memory where) internal {
    if (!diverged) divergedAt = where;
    diverged = true;
  }

  function _sign(CampaignV4 c, CampaignV4.Order memory o) internal view returns (bytes memory) {
    (uint8 v, bytes32 r, bytes32 s) = vm.sign(keyOf[o.maker], c.hashOrder(o));
    return abi.encodePacked(r, s, v);
  }

  function _actor(uint256 seed) internal view returns (address) {
    return actors[seed % actors.length];
  }

  function _fund(address who) internal {
    usdc.mint(who, 1e18);
    vm.startPrank(who);
    usdc.approve(address(lazy), type(uint256).max);
    usdc.approve(address(eager), type(uint256).max);
    vm.stopPrank();
  }
}

/// The money rules an external audit will check, tested after every action of every run.
contract CampaignV4InvariantTest is Test {
  uint256 internal constant RAY = 1e27;

  CampaignHandler internal h;
  CampaignV4 internal lazy;
  CampaignV4 internal eager;
  TestUSDC internal usdc;

  function setUp() public {
    h = new CampaignHandler();
    lazy = h.lazy();
    eager = h.eager();
    usdc = h.usdc();

    bytes4[] memory selectors = new bytes4[](11);
    selectors[0] = CampaignHandler.deposit.selector;
    selectors[1] = CampaignHandler.refund.selector;
    selectors[2] = CampaignHandler.withdraw.selector;
    selectors[3] = CampaignHandler.returnFunds.selector;
    selectors[4] = CampaignHandler.returnFundsToAll.selector;
    selectors[5] = CampaignHandler.claim.selector;
    selectors[6] = CampaignHandler.transfer.selector;
    selectors[7] = CampaignHandler.fill.selector;
    selectors[8] = CampaignHandler.fillAgain.selector;
    selectors[9] = CampaignHandler.settlePartial.selector;
    selectors[10] = CampaignHandler.closePool.selector;
    targetSelector(FuzzSelector({addr: address(h), selectors: selectors}));
    targetContract(address(h));
  }

  /// The pool holds exactly what it owes: the deposits not taken plus the reward reserve.
  function invariant_solvent() public view {
    assertEq(usdc.balanceOf(address(lazy)), lazy.poolTotal() + lazy.rewardReserves(), "lazy");
    assertEq(usdc.balanceOf(address(eager)), eager.poolTotal() + eager.rewardReserves(), "eager");
  }

  /// Both counters match the money that went in and out. Claims never exceed returns.
  function invariant_books() public view {
    assertEq(lazy.poolTotal(), h.deposited() - h.refunded() - h.withdrawn(), "pool");
    assertLe(h.claimed(), h.returned(), "claimed more than returned");
    assertEq(lazy.rewardReserves(), h.returned() - h.claimed(), "reserve");
  }

  /// Settling late (lazy) or at once (eager) gives the same numbers for everyone.
  function invariant_lazySettleMatchesEager() public view {
    assertFalse(h.diverged(), h.divergedAt());
    assertEq(lazy.currentCohort(), eager.currentCohort(), "cohorts");
    assertEq(lazy.poolTotal(), eager.poolTotal(), "pool");
    assertEq(lazy.rewardReserves(), eager.rewardReserves(), "reserve");
    assertEq(lazy.totalShares(), eager.totalShares(), "total shares");
    assertEq(lazy.poolClosed(), eager.poolClosed(), "closed");

    uint256 head = lazy.currentCohort();
    uint256[] memory ids = h.cohortIds();
    for (uint256 i; i < h.actorCount(); i++) {
      address who = h.actors(i);
      assertEq(lazy.refundableOf(who), eager.refundableOf(who), "refundable");
      assertEq(lazy.pendingRewardOf(who, ids), eager.pendingRewardOf(who, ids), "reward");
      for (uint256 n = 1; n <= head; n++) {
        assertEq(lazy.cohortSharesOf(who, n), eager.cohortSharesOf(who, n), "shares");
      }
    }
  }

  /// The shares people hold add up to what each cohort minted, give or take rounding:
  /// under one unit per holder per conversion.
  function invariant_sharesAddUp() public view {
    uint256 head = lazy.currentCohort();
    uint256 slack = h.actorCount() * head;
    for (uint256 n = 1; n <= head; n++) {
      uint256 held = _held(n);
      uint256 minted = lazy.totalCohortShares(n);
      assertLe(held, minted + slack, "more shares held than minted");
      assertGe(held + slack, minted, "shares lost");
    }
  }

  /// Believers can take back at least everything in the pool, and at most a little rounding more.
  function invariant_refundsAddUp() public view {
    uint256 sum;
    for (uint256 i; i < h.actorCount(); i++) sum += lazy.refundableOf(h.actors(i));
    uint256 pool = lazy.poolTotal();
    assertGe(sum, pool, "money stuck in the pool");
    assertLe(sum, pool + h.actorCount() * lazy.currentCohort(), "pool promises too much");
  }

  /// What believers are owed exceeds the reserve only by rounding. Two sources, both bounded:
  /// one unit per reward realisation, and rewards on the few extra shares that conversion
  /// rounding can create (counted per cohort, at that cohort's reward rate).
  function invariant_rewardsCovered() public view {
    uint256 head = lazy.currentCohort();
    uint256[] memory ids = h.cohortIds();
    uint256 owed;
    for (uint256 i; i < h.actorCount(); i++) owed += lazy.pendingRewardOf(h.actors(i), ids);

    uint256 slack = h.realisations() + h.actorCount() * head;
    uint256 globalAcc = lazy.globalAccRay();
    for (uint256 n = 1; n <= head; n++) {
      uint256 held = _held(n);
      uint256 minted = lazy.totalCohortShares(n);
      if (held > minted) slack += ((held - minted) * (lazy.cohortAccRay(n) + globalAcc)) / RAY + 1;
    }
    assertLe(owed, lazy.rewardReserves() + slack, "rewards owed beyond the reserve");
  }

  /// An order ends with the next payout to its cohort: nobody gets both the payout and the price
  /// from before it.
  function invariant_noStaleFills() public view {
    assertEq(h.staleFills(), 0, "an order outlived a payout");
  }

  /// A closed pool stays closed and never takes another deposit.
  function invariant_closedStaysClosed() public view {
    assertEq(h.depositsAfterClose(), 0, "deposit after close");
    assertEq(lazy.poolClosed(), h.closed(), "lazy");
    assertEq(eager.poolClosed(), h.closed(), "eager");
  }

  /// At the end of every run, everyone takes everything out. The pool empties completely, and
  /// every reward is paid unless the reserve itself ran dry.
  function afterInvariant() public {
    h.drain();
    assertFalse(h.diverged(), h.divergedAt());
    assertEq(lazy.poolTotal(), 0, "pool not empty after every refund");
    assertEq(eager.poolTotal(), 0, "eager pool not empty");
    invariant_solvent();
    invariant_books();
    if (lazy.currentCohort() == 0) return;
    uint256[] memory ids = h.cohortIds();
    for (uint256 i; i < h.actorCount(); i++) {
      address who = h.actors(i);
      if (lazy.rewardReserves() > 0) assertEq(lazy.pendingRewardOf(who, ids), 0, "reward left unpaid");
      assertEq(lazy.pendingRewardOf(who, ids), eager.pendingRewardOf(who, ids), "reward after drain");
    }
  }

  function _held(uint256 n) internal view returns (uint256 held) {
    for (uint256 i; i < h.actorCount(); i++) held += lazy.cohortSharesOf(h.actors(i), n);
  }
}
