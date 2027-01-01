// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/*
  CampaignV4 — pool-of-deposits with mint-on-withdrawal cohorts + on-chain premarket.

  MENTAL MODEL (matches the Akrenia whiteboard exactly)
  ─────────────────────────────────────────────────────
  • Believers deposit USDC into ONE shared pool. Their pool balance is fully
    refundable, any time, 1:1 — until the creator actually takes it.
  • When the creator WITHDRAWS `amount`, cohort shares are born: a fraction
    f = amount / poolTotal of EVERY depositor's current pool balance converts into
    shares of a brand-new cohort C_n. The un-taken remainder stays refundable.
  • The creator returns profit to ONE cohort (returnFunds) or uniformly per share
    across ALL cohorts (returnFundsToAll). Believers claim it as USDC.
  • Cohort shares are transferable and tradeable on a built-in premarket:
    EIP-712 signed orders, filled peer-to-peer on-chain (partial fills supported).
  • The creator can close the pool for good (closePool). A closed pool takes no new
    deposits; refunds, withdrawals, returns, claims and the premarket keep working.

  WHAT CHANGED FROM V3
  ────────────────────
  1. The role is called `creator`, not `angel` (state, modifier, error, events).
  2. `closePool()`: one-way; afterwards `deposit` reverts with `DepositsClosed`.
  3. A share move settles both sides through the moved cohort only, not through the
     newest one. So a new withdrawal no longer makes resting orders unfillable, and a
     taker still never pays for a maker's settle backlog (see `fillOrder`).
  4. The EIP-712 domain name is "CampaignV4".
  5. An order is good only until the next payout that reaches its cohort. Shares are worth
     less once their profit is paid out, so an old bid would overpay for them: whoever
     filled it kept the payout and got the old price as well. The maker therefore signs the
     payout counter (`Order.accRay`), and `fillOrder` refuses an order once it has moved.
     Withdrawals and payouts to other cohorts leave the order alone.
  6. A contract wallet can sign orders too (EIP-1271). V3 took only signatures of ordinary
     wallets, so whoever used a smart wallet could fill orders and never place one.

  WHY IT SCALES
  ─────────────
  A withdrawal converts a slice of thousands of balances at once. We never iterate
  holders: each withdrawal stores one number f_n, and every believer's shares are
  realised lazily the next time they touch the contract (`_settle`). Rewards use a
  per-cohort accumulator (targeted) plus one global accumulator (uniform) — O(1).

  No external libraries: minimal IERC20, inline safe-transfer, reentrancy latch,
  init latch, and hand-rolled EIP-712 are all defined here on purpose.

  SOLVENCY
  ────────
  Contract USDC == poolTotal + rewardReserves at all times (two exact counters).
  Refunds decrement poolTotal; claims decrement rewardReserves; each underflow-
  reverts, so the two obligations can never raid one another. Integer flooring of
  conversions/rewards always rounds in the contract's favour.
*/

interface IERC20 {
  function transfer(address to, uint256 value) external returns (bool);
  function transferFrom(address from, address to, uint256 value) external returns (bool);
  function balanceOf(address account) external view returns (uint256);
}

contract CampaignV4 {
  // ─────────────────────────── fixed-point ───────────────────────────
  uint256 private constant RAY = 1e27;
  // secp256k1 half-order, for EIP-2 low-s signature malleability protection
  uint256 private constant SECP_HALF_N = 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0;
  // the selector of EIP-1271's isValidSignature(bytes32,bytes), and what it returns for "yes"
  bytes4 private constant EIP1271_MAGIC = 0x1626ba7e;

  // ─────────────────────────── errors ───────────────────────────
  error AlreadyInitialized();
  error NotCreator();
  error ZeroAddress();
  error ZeroAmount();
  error Reentrancy();
  error InsufficientPool();
  error InsufficientRefund();
  error InsufficientShares();
  error EmptyCohort();
  error UnknownCohort();
  error TransferFailed();
  error OrderExpired();
  error OrderInactive();
  error BadSignature();
  error Overfill();
  error NotMaker();
  error DustWithdraw();
  error MakerNotSettled();
  error SelfFill();
  error TokenNotContract();
  error DepositsClosed();
  error StaleOrder();

  // ─────────────────────────── events ───────────────────────────
  event Initialized(address indexed creator, address indexed token);
  event Deposited(address indexed believer, uint256 amount);
  event Refunded(address indexed believer, uint256 amount);
  event Withdrawn(uint256 indexed cohortId, uint256 amount, uint256 fractionRay);
  event FundsReturned(uint256 indexed cohortId, uint256 amount);
  event FundsReturnedToAll(uint256 amount);
  event Claimed(address indexed believer, uint256 amount);
  event SharesTransferred(uint256 indexed cohortId, address indexed from, address indexed to, uint256 amount);
  event OrderFilled(bytes32 indexed orderHash, address indexed maker, address indexed taker, uint256 cohortId, uint256 shares, uint256 usdc, bool makerIsSeller);
  event OrderCancelled(bytes32 indexed orderHash, address indexed maker);
  event OrdersInvalidated(address indexed maker, uint256 minValidNonce);
  event Settled(address indexed user, uint256 uptoCohort);
  event PoolClosed();

  // ─────────────────────────── config ───────────────────────────
  address public creator;
  IERC20 public token;
  bool private _initialized;
  /// @notice One-way: once true, the pool never takes deposits again.
  bool public poolClosed;
  uint256 private _lock;
  bytes32 public DOMAIN_SEPARATOR;

  // ─────────────────────────── pool state ───────────────────────────
  uint256 public poolTotal;
  mapping(address => uint256) private _poolBalance;
  mapping(address => uint256) public settledUpTo;

  // ─────────────────────────── cohort state ───────────────────────────
  uint256 public currentCohort;
  mapping(uint256 => uint256) public cohortFractionRay;
  mapping(uint256 => uint256) public totalCohortShares;
  mapping(uint256 => mapping(address => uint256)) private _cohortShares;
  uint256 public totalShares;

  // ─────────────────────────── reward state ───────────────────────────
  mapping(uint256 => uint256) public cohortAccRay;
  uint256 public globalAccRay;
  mapping(uint256 => uint256) public globalAccAtBirthRay;
  mapping(uint256 => mapping(address => uint256)) private _rewardDebt;
  mapping(address => uint256) private _accruedReward; // realised, unclaimed USDC
  uint256 public rewardReserves;

  // ─────────────────────────── premarket state ───────────────────────────
  bytes32 private constant ORDER_TYPEHASH =
    keccak256("Order(address maker,bool isSell,uint256 cohortId,uint256 shareAmount,uint256 usdcAmount,uint256 nonce,uint256 deadline,uint256 accRay)");
  struct Order {
    address maker;
    bool isSell;        // true: maker sells cohort shares for USDC; false: maker buys shares with USDC
    uint256 cohortId;
    uint256 shareAmount;
    uint256 usdcAmount; // total USDC for the full shareAmount
    uint256 nonce;
    uint256 deadline;
    uint256 accRay;      // cohortAccRay[cohortId] + globalAccRay when signed
  }
  mapping(bytes32 => uint256) public orderFilled;   // shares filled per order hash
  mapping(bytes32 => bool) public orderCancelled;
  /// @notice Orders with nonce < this are invalid — lets a maker bulk-cancel all outstanding orders.
  mapping(address => uint256) public minValidNonce;

  /// @notice Max cohorts realised per `settleTo` chunk isn't fixed; callers pick the range.
  /// A withdrawal must take at least this fraction (1/BPS) of the pool, bounding cohort growth.
  uint256 private constant MIN_WITHDRAW_BPS = 10_000; // 0.01% of pool

  // ─────────────────────────── modifiers ───────────────────────────
  modifier onlyCreator() {
    if (msg.sender != creator) revert NotCreator();
    _;
  }

  modifier nonReentrant() {
    if (_lock == 1) revert Reentrancy();
    _lock = 1;
    _;
    _lock = 0;
  }

  // NOTE: implementation is locked in the constructor; campaigns are initialized clones.
  constructor() {
    _initialized = true;
  }

  function initialize(address _creator, address _token) external {
    if (_initialized) revert AlreadyInitialized();
    if (_creator == address(0) || _token == address(0)) revert ZeroAddress();
    uint256 codeSize;
    assembly { codeSize := extcodesize(_token) }
    if (codeSize == 0) revert TokenNotContract(); // guards against a misconfigured EOA token
    _initialized = true;
    creator = _creator;
    token = IERC20(_token);
    DOMAIN_SEPARATOR = keccak256(
      abi.encode(
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
        keccak256("CampaignV4"),
        keccak256("1"),
        block.chainid,
        address(this)
      )
    );
    emit Initialized(_creator, _token);
  }

  // ═══════════════════════════ believer actions ═══════════════════════════

  function deposit(uint256 amount) external nonReentrant {
    if (poolClosed) revert DepositsClosed();
    if (amount == 0) revert ZeroAmount();
    _settle(msg.sender);
    _poolBalance[msg.sender] += amount;
    poolTotal += amount;
    _pull(msg.sender, amount);
    emit Deposited(msg.sender, amount);
  }

  function refund(uint256 amount) external nonReentrant {
    if (amount == 0) revert ZeroAmount();
    _settle(msg.sender);
    if (amount > _poolBalance[msg.sender]) revert InsufficientRefund();
    // Per-cohort flooring can leave Σ balances a few base units above poolTotal (sub-cent).
    // Clamp so the last refunder never reverts; the tiny residue stays as unrefundable dust.
    if (amount > poolTotal) amount = poolTotal;
    _poolBalance[msg.sender] -= amount;
    poolTotal -= amount;
    _push(msg.sender, amount);
    emit Refunded(msg.sender, amount);
  }

  function claim(uint256[] calldata cohortIds) external nonReentrant {
    _settle(msg.sender);
    for (uint256 i = 0; i < cohortIds.length; i++) {
      uint256 n = cohortIds[i];
      if (n == 0 || n > currentCohort) revert UnknownCohort();
      _realizeReward(msg.sender, n);
      _resyncDebt(msg.sender, n);
    }
    // Clamp to reserves: cross-cohort conversion dust can make Σ owed exceed Σ returned by a few
    // base units; without this the last claimant would revert. Unpaid remainder stays claimable
    // once the creator returns more funds. Solvency preserved either way.
    uint256 owed = _accruedReward[msg.sender];
    if (owed > rewardReserves) owed = rewardReserves;
    if (owed == 0) revert ZeroAmount();
    _accruedReward[msg.sender] -= owed;
    rewardReserves -= owed;
    _push(msg.sender, owed);
    emit Claimed(msg.sender, owed);
  }

  /// @notice Transfer cohort shares directly (premarket settlement uses the same path).
  function transferShares(uint256 cohortId, address to, uint256 amount) external nonReentrant {
    if (to == address(0)) revert ZeroAddress();
    if (amount == 0) revert ZeroAmount();
    _moveShares(cohortId, msg.sender, to, amount);
  }

  // ═══════════════════════════ creator actions ═══════════════════════════

  /// @notice Close the pool for good. A closed pool takes no new deposits. Nothing else stops:
  /// believers can still refund what the creator has not taken, the creator can still withdraw
  /// and return funds, and claims, transfers and the premarket work as before.
  function closePool() external onlyCreator {
    if (poolClosed) revert DepositsClosed();
    poolClosed = true;
    emit PoolClosed();
  }

  function withdraw(uint256 amount) external onlyCreator nonReentrant {
    if (amount == 0) revert ZeroAmount();
    uint256 pool = poolTotal;
    if (amount > pool) revert InsufficientPool();
    // Each withdrawal mints a cohort; require a meaningful slice (>= 0.01% of pool) so the creator
    // cannot spam thousands of dust cohorts to inflate everyone's settle cost past the gas limit.
    if (amount * MIN_WITHDRAW_BPS < pool) revert DustWithdraw();

    uint256 n = ++currentCohort;
    uint256 f = amount * RAY / pool;
    cohortFractionRay[n] = f;
    totalCohortShares[n] = amount;       // shares minted == USDC taken (1:1)
    totalShares += amount;
    globalAccAtBirthRay[n] = globalAccRay;

    poolTotal = pool - amount;
    _push(creator, amount);
    emit Withdrawn(n, amount, f);
  }

  function returnFunds(uint256 amount, uint256 cohortId) external onlyCreator nonReentrant {
    if (amount == 0) revert ZeroAmount();
    if (cohortId == 0 || cohortId > currentCohort) revert UnknownCohort();
    uint256 shares = totalCohortShares[cohortId];
    if (shares == 0) revert EmptyCohort();
    _pull(msg.sender, amount);
    cohortAccRay[cohortId] += amount * RAY / shares;
    rewardReserves += amount;
    emit FundsReturned(cohortId, amount);
  }

  function returnFundsToAll(uint256 amount) external onlyCreator nonReentrant {
    if (amount == 0) revert ZeroAmount();
    uint256 shares = totalShares;
    if (shares == 0) revert EmptyCohort();
    _pull(msg.sender, amount);
    globalAccRay += amount * RAY / shares;
    rewardReserves += amount;
    emit FundsReturnedToAll(amount);
  }

  // ═══════════════════════════ premarket (EIP-712) ═══════════════════════════

  function hashOrder(Order calldata o) public view returns (bytes32) {
    bytes32 structHash = keccak256(
      abi.encode(ORDER_TYPEHASH, o.maker, o.isSell, o.cohortId, o.shareAmount, o.usdcAmount, o.nonce, o.deadline, o.accRay)
    );
    return keccak256(abi.encodePacked("\x19\x01", DOMAIN_SEPARATOR, structHash));
  }

  /// @notice Fill (part of) a maker's signed order. Taker is msg.sender.
  /// USDC moves peer-to-peer; both sides must have approved this contract for USDC.
  function fillOrder(Order calldata o, bytes calldata signature, uint256 fillShares) external nonReentrant {
    if (fillShares == 0) revert ZeroAmount();
    if (msg.sender == o.maker) revert SelfFill();               // no wash-trading own orders
    if (block.timestamp > o.deadline) revert OrderExpired();
    if (o.cohortId == 0 || o.cohortId > currentCohort) revert UnknownCohort();
    if (o.accRay != cohortAccRay[o.cohortId] + globalAccRay) revert StaleOrder(); // a payout landed since
    if (o.nonce < minValidNonce[o.maker]) revert OrderInactive(); // bulk-cancelled
    // `_moveShares` settles both sides through `o.cohortId` only. The taker must never pay for the
    // maker's settle backlog, so the maker's part must be O(1): either they are already settled
    // through the order's cohort, or they hold no pool balance (which settles in one step).
    // Cohorts born after `o.cohortId` play no part, so a new withdrawal never makes this order
    // unfillable. The taker pays only for its own settle.
    if (settledUpTo[o.maker] < o.cohortId && _poolBalance[o.maker] != 0) revert MakerNotSettled();

    bytes32 h = hashOrder(o);
    if (orderCancelled[h]) revert OrderInactive();
    uint256 filled = orderFilled[h];
    uint256 newFilled = filled + fillShares;
    if (newFilled > o.shareAmount) revert Overfill();
    if (!_validSig(o.maker, h, signature)) revert BadSignature();

    orderFilled[h] = newFilled;

    // Running-total settlement so ANY partition of fills sums to exactly the order's rate
    // (per-fill rounding would otherwise be super/sub-additive and leak dust across splits).
    // Sell: ceil (maker-protective); Buy: floor (maker-protective).
    uint256 usdc = o.isSell
      ? _ceilDiv(newFilled * o.usdcAmount, o.shareAmount) - _ceilDiv(filled * o.usdcAmount, o.shareAmount)
      : (newFilled * o.usdcAmount) / o.shareAmount - (filled * o.usdcAmount) / o.shareAmount;
    if (usdc == 0) revert ZeroAmount();                        // no free shares / zero-price fills

    if (o.isSell) {
      _moveShares(o.cohortId, o.maker, msg.sender, fillShares); // shares maker -> taker
      _pullTo(msg.sender, o.maker, usdc);                       // USDC taker -> maker
    } else {
      _moveShares(o.cohortId, msg.sender, o.maker, fillShares); // shares taker -> maker
      _pullTo(o.maker, msg.sender, usdc);                       // USDC maker -> taker
    }
    emit OrderFilled(h, o.maker, msg.sender, o.cohortId, fillShares, usdc, o.isSell);
  }

  function cancelOrder(Order calldata o) external {
    if (msg.sender != o.maker) revert NotMaker();
    bytes32 h = hashOrder(o);
    orderCancelled[h] = true;
    emit OrderCancelled(h, msg.sender);
  }

  /// @notice Bulk-cancel: invalidate every one of the caller's orders with nonce < `nonce`.
  function invalidateOrdersBelow(uint256 nonce) external {
    if (nonce > minValidNonce[msg.sender]) {
      minValidNonce[msg.sender] = nonce;
      emit OrdersInvalidated(msg.sender, nonce);
    }
  }

  // ═══════════════════════════ settlement internals ═══════════════════════════

  /// @notice Realise a user's cohort shares up to (and including) `toCohort`, in a bounded range.
  /// Anyone may call this for anyone — it only ever advances the user's checkpoint (helps them).
  /// A user with a huge backlog whose action would exceed the block gas limit can catch up in
  /// chunks here first; afterwards their action's internal `_settle` is a no-op. This is the
  /// escape hatch that keeps principal/shares recoverable regardless of cohort count.
  function settleTo(address user, uint256 toCohort) public {
    uint256 from = settledUpTo[user];
    uint256 last = currentCohort;
    if (toCohort > last) toCohort = last;
    if (from >= toCohort) return;

    uint256 bal = _poolBalance[user];
    if (bal == 0) { settledUpTo[user] = last; emit Settled(user, last); return; }

    for (uint256 k = from + 1; k <= toCohort; k++) {
      uint256 conv = bal * cohortFractionRay[k] / RAY;
      if (conv != 0) {
        _cohortShares[k][user] += conv;
        _rewardDebt[k][user] += conv * globalAccAtBirthRay[k] / RAY;
        bal -= conv;
      }
      if (bal == 0) {
        // remaining cohorts convert nothing — jump straight to the head
        _poolBalance[user] = 0;
        settledUpTo[user] = last;
        emit Settled(user, last);
        return;
      }
    }
    _poolBalance[user] = bal;
    settledUpTo[user] = toCohort;
    emit Settled(user, toCohort);
  }

  function _settle(address user) internal {
    settleTo(user, currentCohort);
  }

  function _moveShares(uint256 n, address fromAddr, address toAddr, uint256 amount) internal {
    if (n == 0 || n > currentCohort) revert UnknownCohort();
    // Self-move is a no-op on balances but would call `_realizeReward(user, n)` twice against the
    // same debt slot before any `_resyncDebt`, double-crediting the user's pending reward and
    // letting them drain `rewardReserves` from honest holders. `fillOrder` already blocks self-fill;
    // this closes the same hole for the direct `transferShares` path.
    if (fromAddr == toAddr) revert SelfFill();
    // Settle both sides through cohort n only. That materialises their cohort-n shares and reward
    // debt, which is all this move reads or writes. Later cohorts stay lazy: settling them touches
    // only the user's pool balance and cohorts > n, so doing it now or later gives the same state.
    settleTo(fromAddr, n);
    settleTo(toAddr, n);
    _realizeReward(fromAddr, n);
    _realizeReward(toAddr, n);
    uint256 fromShares = _cohortShares[n][fromAddr];
    if (amount > fromShares) revert InsufficientShares();
    _cohortShares[n][fromAddr] = fromShares - amount;
    _cohortShares[n][toAddr] += amount;
    _resyncDebt(fromAddr, n);
    _resyncDebt(toAddr, n);
    emit SharesTransferred(n, fromAddr, toAddr, amount);
  }

  // realise a user's pending reward for cohort n into their unclaimed bucket
  function _realizeReward(address user, uint256 n) internal {
    uint256 earned = _cohortShares[n][user] * (cohortAccRay[n] + globalAccRay) / RAY;
    uint256 debt = _rewardDebt[n][user];
    if (earned > debt) _accruedReward[user] += earned - debt;
  }

  function _resyncDebt(address user, uint256 n) internal {
    _rewardDebt[n][user] = _cohortShares[n][user] * (cohortAccRay[n] + globalAccRay) / RAY;
  }

  // ═══════════════════════════ signature / math ═══════════════════════════

  /// @dev An ordinary wallet signs with its key. A contract wallet has no key, so it is asked (EIP-1271).
  function _validSig(address signer, bytes32 digest, bytes calldata sig) internal view returns (bool) {
    return _signedByKey(signer, digest, sig) || (signer.code.length != 0 && _acceptedByWallet(signer, digest, sig));
  }

  function _signedByKey(address signer, bytes32 digest, bytes calldata sig) private pure returns (bool) {
    if (sig.length != 65) return false;
    bytes32 r;
    bytes32 s;
    uint8 v;
    assembly {
      r := calldataload(sig.offset)
      s := calldataload(add(sig.offset, 32))
      v := byte(0, calldataload(add(sig.offset, 64)))
    }
    if (uint256(s) > SECP_HALF_N) return false; // low-s only (EIP-2)
    if (v != 27 && v != 28) return false;
    address rec = ecrecover(digest, v, r, s);
    return rec != address(0) && rec == signer;
  }

  /// @dev `isValidSignature(bytes32,bytes)` answers with its own selector, padded to a full word. The whole word is
  /// compared, so a fallback that only echoes its input does not pass. A static call: the wallet can change nothing.
  /// Not more than that word is copied, whatever the wallet returns.
  function _acceptedByWallet(address wallet, bytes32 digest, bytes calldata sig) private view returns (bool accepted) {
    bytes memory question = abi.encodeWithSelector(EIP1271_MAGIC, digest, sig);
    bytes32 answer;
    assembly {
      mstore(0, 0)
      accepted := staticcall(gas(), wallet, add(question, 32), mload(question), 0, 32)
      accepted := and(accepted, gt(returndatasize(), 31))
      answer := mload(0)
    }
    return accepted && answer == bytes32(EIP1271_MAGIC);
  }

  function _ceilDiv(uint256 a, uint256 b) internal pure returns (uint256) {
    return (a + b - 1) / b;
  }

  // ═══════════════════════════ views ═══════════════════════════

  function refundableOf(address user) public view returns (uint256 bal) {
    bal = _poolBalance[user];
    if (bal == 0) return 0;
    for (uint256 k = settledUpTo[user] + 1; k <= currentCohort; k++) {
      bal -= bal * cohortFractionRay[k] / RAY;
      if (bal == 0) break;
    }
    // Never report more than the pool can actually back, so `refund(refundableOf(u))` never reverts.
    if (bal > poolTotal) bal = poolTotal;
  }

  function cohortSharesOf(address user, uint256 n) public view returns (uint256) {
    if (n == 0 || n > currentCohort) return 0;
    if (n <= settledUpTo[user]) return _cohortShares[n][user];
    uint256 bal = _poolBalance[user];
    for (uint256 k = settledUpTo[user] + 1; k < n; k++) {
      bal -= bal * cohortFractionRay[k] / RAY;
    }
    return _cohortShares[n][user] + bal * cohortFractionRay[n] / RAY;
  }

  function pendingRewardOf(address user, uint256[] calldata cohortIds) external view returns (uint256 owed) {
    owed = _accruedReward[user];
    for (uint256 i = 0; i < cohortIds.length; i++) {
      uint256 n = cohortIds[i];
      if (n == 0 || n > currentCohort) continue;
      uint256 shares = cohortSharesOf(user, n);
      if (shares == 0) continue;
      uint256 accrued = shares * (cohortAccRay[n] + globalAccRay) / RAY;
      uint256 debt = n <= settledUpTo[user]
        ? _rewardDebt[n][user]
        : shares * globalAccAtBirthRay[n] / RAY;
      if (accrued > debt) owed += accrued - debt;
    }
  }

  // ═══════════════════════════ token plumbing ═══════════════════════════

  function _pull(address from, uint256 amount) private {
    _call(abi.encodeWithSelector(IERC20.transferFrom.selector, from, address(this), amount));
  }

  function _pullTo(address from, address to, uint256 amount) private {
    if (amount != 0) _call(abi.encodeWithSelector(IERC20.transferFrom.selector, from, to, amount));
  }

  function _push(address to, uint256 amount) private {
    _call(abi.encodeWithSelector(IERC20.transfer.selector, to, amount));
  }

  function _call(bytes memory data) private {
    (bool ok, bytes memory ret) = address(token).call(data);
    if (!ok || (ret.length != 0 && !abi.decode(ret, (bool)))) revert TransferFailed();
  }
}
