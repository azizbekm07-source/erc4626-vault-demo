// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
import "@openzeppelin/contracts/token/ERC20/extensions/ERC4626.sol";
// Unrestricted test controls. Never deploy these fixtures with real assets.
contract TestUSD is ERC20 {
    constructor() ERC20("Test USD","tUSD") {}
    function decimals() public pure override returns(uint8){return 6;}
    function issue(address to,uint256 amount) external {_mint(to,amount);}
    function simulateLoss(address from,uint256 amount) external {_burn(from,amount);}
}
contract TestStrategy is ERC4626 {
    constructor(IERC20 token) ERC20("Mock Strategy","MS") ERC4626(token) {}
}
