// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @dev A wallet that is a contract, like a Safe or the Coinbase Smart Wallet. It has no key of its own. Its owner acts
/// through `execute`, and it says itself which signatures it accepts (EIP-1271).
contract MockSmartWallet {
  address public immutable owner;
  /// Returned in place of an honest answer, byte for byte.
  bytes private _answer;
  bool private _isOdd;

  constructor(address owner_) {
    owner = owner_;
  }

  function execute(address target, bytes calldata data) external returns (bytes memory) {
    require(msg.sender == owner, "not the owner");
    (bool ok, bytes memory result) = target.call(data);
    if (!ok) {
      assembly {
        revert(add(result, 32), mload(result))
      }
    }
    return result;
  }

  function answerWith(bytes calldata answer) external {
    _answer = answer;
    _isOdd = true;
  }

  /// @dev The signature comes in a wrapper, as smart wallets have it: a word that names the owner, and then what that
  /// owner has signed. So it is longer than 65 bytes.
  function isValidSignature(bytes32 hash, bytes calldata signature) external view returns (bytes4) {
    if (_isOdd) {
      bytes memory answer = _answer;
      assembly {
        return(add(answer, 32), mload(answer))
      }
    }
    if (signature.length != 97) return 0xffffffff;
    bytes32 r = bytes32(signature[32:64]);
    bytes32 s = bytes32(signature[64:96]);
    return ecrecover(hash, uint8(signature[96]), r, s) == owner ? bytes4(0x1626ba7e) : bytes4(0xffffffff);
  }
}
