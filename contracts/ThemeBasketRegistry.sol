// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";

/// @title ThemeBasketRegistry
/// @notice Append-only on-chain registry of theme-basket recipes for StockFOMO.
///         Eligibility: publisher must hold at least one official Agent ID (ERC-721).
///         This contract never custodies assets, never transfers tokens, never charges
///         fees, has no withdraw path, no upgrade/proxy backdoor, and no admin path
///         to edit or delete anyone's recipe.
///
///         Recipe ids are 0-indexed: the first successful publish gets id 0
///         (`id = recipeCount()` before the push).
///
///         Extra safety (documented, does not fight the spec):
///         - each leg.token must be non-zero
///         - each leg.bps must be > 0
///         The official underlying token allowlist is NOT hardcoded here; the
///         frontend constrains which tokens may be submitted.
contract ThemeBasketRegistry {
    /// @notice One weight leg of a theme basket recipe.
    struct Leg {
        address token;
        uint16 bps;
    }

    /// @notice Stored recipe. Append-only; never mutated after publish.
    struct Recipe {
        address publisher;
        string themeId;
        string themeLabel;
        Leg[] legs;
    }

    /// @notice Official Agent ID ERC-721 used for publish eligibility. Immutable.
    IERC721 public immutable agentId;

    /// @dev Append-only recipe storage. Index == recipe id (0-indexed).
    Recipe[] private _recipes;

    /// @dev Per-publisher list of recipe ids they published.
    mapping(address => uint256[]) private _recipesOf;

    /// @dev Tracks whether an address has published at least once (for publisherCount).
    mapping(address => bool) private _hasPublished;

    /// @notice Number of unique publishers who have successfully called publish at least once.
    uint256 public publisherCount;

    /// @notice Emitted on every successful append-only publish.
    /// @param id 0-indexed recipe id (= recipeCount before the push).
    /// @param publisher Address that published (must hold Agent ID).
    /// @param themeId Caller-supplied theme identifier string.
    event RecipePublished(uint256 id, address indexed publisher, string themeId);

    error ZeroAgentId();
    error NoAgentId();
    error InvalidLegsLength();
    error InvalidBpsSum();
    error ZeroToken();
    error ZeroBps();
    error RecipeNotFound();

    /// @param agentId_ Official Agent ID ERC-721 address (immutable).
    constructor(address agentId_) {
        if (agentId_ == address(0)) revert ZeroAgentId();
        agentId = IERC721(agentId_);
    }

    /// @notice Append a new theme-basket recipe. Requires Agent ID balance > 0.
    /// @param themeId Caller theme identifier (opaque string; not uniqueness-checked).
    /// @param themeLabel Human-readable theme label.
    /// @param legs 1–10 legs; each token != address(0), each bps > 0, sum(bps) == 10000.
    function publish(string calldata themeId, string calldata themeLabel, Leg[] calldata legs) external {
        if (agentId.balanceOf(msg.sender) == 0) revert NoAgentId();

        uint256 n = legs.length;
        if (n == 0 || n > 10) revert InvalidLegsLength();

        uint256 bpsSum;
        for (uint256 i; i < n; ) {
            if (legs[i].token == address(0)) revert ZeroToken();
            if (legs[i].bps == 0) revert ZeroBps();
            bpsSum += legs[i].bps;
            unchecked {
                ++i;
            }
        }
        if (bpsSum != 10_000) revert InvalidBpsSum();

        uint256 id = _recipes.length;

        Recipe storage r = _recipes.push();
        r.publisher = msg.sender;
        r.themeId = themeId;
        r.themeLabel = themeLabel;
        for (uint256 i; i < n; ) {
            r.legs.push(Leg({token: legs[i].token, bps: legs[i].bps}));
            unchecked {
                ++i;
            }
        }

        _recipesOf[msg.sender].push(id);

        if (!_hasPublished[msg.sender]) {
            _hasPublished[msg.sender] = true;
            unchecked {
                ++publisherCount;
            }
        }

        emit RecipePublished(id, msg.sender, themeId);
    }

    /// @notice Total number of published recipes (next id if publishing now).
    function recipeCount() external view returns (uint256) {
        return _recipes.length;
    }

    /// @notice Load one recipe by 0-indexed id.
    /// @return publisher Address that published.
    /// @return themeId Theme identifier string.
    /// @return themeLabel Theme label string.
    /// @return legs Copy of the recipe legs.
    function getRecipe(uint256 id)
        external
        view
        returns (address publisher, string memory themeId, string memory themeLabel, Leg[] memory legs)
    {
        if (id >= _recipes.length) revert RecipeNotFound();
        Recipe storage r = _recipes[id];
        publisher = r.publisher;
        themeId = r.themeId;
        themeLabel = r.themeLabel;
        uint256 n = r.legs.length;
        legs = new Leg[](n);
        for (uint256 i; i < n; ) {
            legs[i] = r.legs[i];
            unchecked {
                ++i;
            }
        }
    }

    /// @notice All 0-indexed recipe ids published by `publisher`.
    function recipesOf(address publisher) external view returns (uint256[] memory) {
        return _recipesOf[publisher];
    }
}
