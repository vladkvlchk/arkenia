// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {CampaignV4} from "../contracts/CampaignV4.sol";
import {CampaignV4Factory} from "../contracts/CampaignV4Factory.sol";
import {TestUSDC} from "../contracts/testnet/TestUSDC.sol";

/// Who may say that an order is signed. The maker of it pays if the contract believes somebody else.
contract CampaignV4SignatureTest is Test {
  bytes4 internal constant MAGIC = 0x1626ba7e;

  CampaignV4 internal campaign;
  address internal taker = makeAddr("taker");

  function setUp() public {
    TestUSDC usdc = new TestUSDC();
    CampaignV4Factory factory = new CampaignV4Factory(address(new CampaignV4()));
    factory.setToken(address(usdc), true);
    campaign = CampaignV4(factory.createCampaign(address(usdc)));
    usdc.mint(taker, 1_000e6);
    vm.startPrank(taker);
    usdc.approve(address(campaign), type(uint256).max);
    campaign.deposit(1_000e6);
    vm.stopPrank();
    campaign.withdraw(1_000e6);
  }

  /// A bid: the taker has all the shares. It fails after the signature, because the maker has no USDC.
  function _bid(address maker) internal pure returns (CampaignV4.Order memory) {
    return CampaignV4.Order(maker, false, 1, 10e6, 10e6, 0, type(uint256).max, 0);
  }

  function _isSignatureRefused(CampaignV4.Order memory o, bytes memory sig) internal returns (bool) {
    vm.prank(taker);
    try campaign.fillOrder(o, sig, 1e6) {
      return false;
    } catch (bytes memory reason) {
      return bytes4(reason) == CampaignV4.BadSignature.selector;
    }
  }

  /// One bit beside the word, or one byte too few, is a no. So is the right word from a wallet that reverts.
  function testFuzz_onlyTheWholeWordIsAYes(uint8 bit, bool isFlipped, bool reverts, uint256 length, bytes calldata sig)
    public
  {
    length = bound(length, 0, 96);
    bytes32 word = bytes32(MAGIC);
    if (isFlipped) word ^= bytes32(uint256(1) << bit);
    bytes memory answer = abi.encodePacked(word, bytes32(type(uint256).max), bytes32(0));
    assembly {
      mstore(answer, length)
    }
    address wallet = makeAddr("wallet");
    vm.etch(wallet, hex"00");
    if (reverts) vm.mockCallRevert(wallet, abi.encodeWithSelector(MAGIC), answer);
    else vm.mockCall(wallet, abi.encodeWithSelector(MAGIC), answer);

    assertEq(_isSignatureRefused(_bid(wallet), sig), isFlipped || reverts || length < 32);
  }

  /// An account without code has nobody to ask, so only its key counts.
  function testFuzz_nobodySignsForSomebodyElse(uint256 key, address maker, bytes calldata junk) public {
    key = bound(key, 1, 115792089237316195423570985008687907852837564279074904382605163141518161494336);
    vm.assume(maker != vm.addr(key) && maker != taker && maker.code.length == 0);
    CampaignV4.Order memory o = _bid(maker);
    (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, campaign.hashOrder(o));

    assertTrue(_isSignatureRefused(o, abi.encodePacked(r, s, v)));
    assertTrue(_isSignatureRefused(o, junk));

    o.maker = vm.addr(key);
    vm.assume(o.maker != taker);
    (v, r, s) = vm.sign(key, campaign.hashOrder(o));
    assertFalse(_isSignatureRefused(o, abi.encodePacked(r, s, v)));
  }
}
