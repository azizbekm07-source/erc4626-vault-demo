# An ERC-4626 vault with a local strategy

**Azizbek Masaidov · Engineering demonstration · Solidity 0.8.28**

This AI-assisted prototype shows how two depositors share gains and losses when a vault invests part of its assets. All 18 checks passed on a local Hardhat network. The strategy uses simulated gains and losses. No public deployment or independent audit has taken place.

## What happens when a second depositor joins?

| Event | Vault assets | Result |
| --- | ---: | --- |
| Alice deposits 1,000 test tokens | 1,000 | Alice receives 1,000 shares. |
| The operator allocates 800 | 1,000 | The vault keeps 200 available for withdrawals. |
| The test strategy gains 100 | ≈1,100 | Each share now represents about 1.10 tokens. |
| Bob deposits 550 | ≈1,650 | Bob receives 500 shares at the updated price. |
| Alice withdraws 800 | ≈850 | The vault uses 750 idle tokens and retrieves 50 from the strategy. |

Bob enters at the updated share price, so the earlier gain stays with Alice. The test then applies a 50-token loss and tracks both users through the remaining operations. After both exit, their balances and the 0.000002-token rounding residue account for all 4,050 test tokens in the scenario.

## How the contracts work

The [vault](contracts/DemoVault.sol) uses OpenZeppelin ERC-4626 for share accounting. It values the strategy position at the amount quoted for redemption. Only the operator can allocate funds or recall them to the vault. A pause stops new deposits, minting and allocation. Withdrawals still depend on strategy liquidity.

The [test fixtures](contracts/Fixtures.sol) let the runner simulate gains and losses. Their unrestricted token controls are for local tests only.

## Evidence

The [test runner](run.cjs) compares previews with executed transactions and checks permissions, emergency recall and two-step ownership transfer. A second vault runs 60 deterministic operations, checking token balances and share supply after each operation. See the [captured results](results.txt).

## First milestone for a real integration

Agree on one underlying asset, chain and strategy. Define how much liquidity must remain available and how to handle delayed redemptions. Test those assumptions on a local fork before choosing a production design. The current model assumes immediate, fee-free withdrawals. It does not cover strategy outages or withdrawal caps. Independent review is needed before handling real funds.


## Reproduce
Use Node.js 24 and npm 10. In the extracted directory run

    npm ci --ignore-scripts
    npm test

The script compiles Solidity 0.8.28 locally with solc-js and uses ethers to run transactions on Hardhat chain 31337. Each run starts from a clean network. See results.txt for the captured run.


