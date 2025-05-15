class Board {
    constructor(size) {
        this.size = size;
        this.grid = Array(size).fill(null).map(() => Array(size).fill(null));
    }

    initialize() {
        this.grid = Array(this.size).fill(null).map(() => Array(this.size).fill(null));
    }

    getMonsterAt(x, y) {
        if (this.isValidCoordinate(x, y)) {
            return this.grid[y][x];
        }
        return null;
    }

    setMonsterAt(x, y, monster) {
        if (this.isValidCoordinate(x, y)) {
            this.grid[y][x] = monster;
        }
    }

    removeMonsterAt(x, y) {
        if (this.isValidCoordinate(x, y)) {
            const monster = this.grid[y][x];
            this.grid[y][x] = null;
            return monster;
        }
        return null;
    }

    isValidCoordinate(x, y) {
        return x >= 0 && x < this.size && y >= 0 && y < this.size;
    }

    getGridState() {
        return this.grid;
    }

}

module.exports = board;

// AI-Assisted Development Notice:
// The initial core game logic and fundamental functionalities within this file
// were developed with the assistance of generative AI (Gemini).
//
// Subsequent modifications or extensions, particularly those related to
// web server implementation, concurrency management,
// or other non-core game features, may have been developed independently
// and are not covered by this initial notice unless specified otherwise
// for those particular changes.
