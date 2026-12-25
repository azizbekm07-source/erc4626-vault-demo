// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
import "@openzeppelin/contracts/token/ERC20/extensions/ERC4626.sol";
import "@openzeppelin/contracts/access/Ownable2Step.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// Local demonstration only. Assumes a trusted, liquid, fee-free strategy.
contract DemoVault is ERC4626, Ownable2Step, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;
    IERC4626 public immutable strategy;
    event Allocated(uint256 assets, uint256 shares);
    event Recalled(uint256 assets);
    constructor(IERC20 token, IERC4626 target, address admin)
        ERC20("Demo Vault","dvUSD") ERC4626(token) Ownable(admin) {
        require(target.asset() == address(token), "Wrong asset");
        strategy = target;
    }
    function totalAssets() public view override returns(uint256) {
        return IERC20(asset()).balanceOf(address(this))
            + strategy.previewRedeem(strategy.balanceOf(address(this)));
    }
    function maxDeposit(address user) public view override returns(uint256) {
        return paused() ? 0 : super.maxDeposit(user);
    }
    function maxMint(address user) public view override returns(uint256) {
        return paused() ? 0 : super.maxMint(user);
    }
    function pause() external onlyOwner { _pause(); }
    function unpause() external onlyOwner { _unpause(); }
    function allocate(uint256 amount) external onlyOwner whenNotPaused nonReentrant {
        IERC20(asset()).forceApprove(address(strategy),amount);
        uint256 shares = strategy.deposit(amount,address(this));
        require(shares > 0, "No strategy shares");
        IERC20(asset()).forceApprove(address(strategy),0);
        emit Allocated(amount,shares);
    }
    function recall() external onlyOwner nonReentrant {
        uint256 shares = strategy.balanceOf(address(this));
        if(shares != 0) emit Recalled(strategy.redeem(shares,address(this),address(this)));
    }
    function _deposit(address caller,address receiver,uint256 assets,uint256 shares)
        internal override nonReentrant whenNotPaused {
        require(shares > 0, "No shares");
        super._deposit(caller,receiver,assets,shares);
    }
    function _withdraw(address caller,address receiver,address owner_,uint256 assets,uint256 shares)
        internal override nonReentrant {
        uint256 idle = IERC20(asset()).balanceOf(address(this));
        if(assets > idle) strategy.withdraw(assets-idle,address(this),address(this));
        super._withdraw(caller,receiver,owner_,assets,shares);
    }
}
