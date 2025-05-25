/*
 * ⚠️ AI-ASSISTED CODE NOTICE ⚠️
 * This file includes code generated or partially assisted by a generative AI tool (e.g., Gemini),
 * strictly for the purpose of developing game logic for the Monster Mayhem project. 
 * No part of this file involves or supports server-side or concurrency logic.
 */

class Board {
    constructor(size) {
        this.size = size;                  // The board will be size x size (ex: 10x10)
        this.grid = [];                    // This is the 2D grid where monsters are placed
        this.initialize();                 // Initialize the grid when board is created
    }

    initialize() {
        // Create a 2D array filled with null (empty cells)
        this.grid = Array(this.size).fill(null).map(() => Array(this.size).fill(null));
    }

    getMonsterAt(x, y) {
        // Return the monster at (x, y), or null if out of bounds
        if (this.isValidCoordinate(x, y)) {
            return this.grid[y][x];
        }
        return null;
    }

    setMonsterAt(x, y, monsterInstance) {
        // Place a monster at (x, y) if valid
        if (this.isValidCoordinate(x, y)) {
            this.grid[y][x] = monsterInstance; // Set the monster in the grid
            // Also update the monster’s internal position
            if (monsterInstance && typeof monsterInstance.setPosition === 'function') {
                monsterInstance.setPosition(x, y);
            }
            return true;
        }
        return false;
    }

    removeMonsterAt(x, y) {
        // Remove and return the monster at (x, y)
        if (this.isValidCoordinate(x, y)) {
            const monster = this.grid[y][x];
            this.grid[y][x] = null; // Clear the cell
            return monster;
        }
        return null;
    }

    moveMonster(oldX, oldY, newX, newY) {
        // Move a monster from old position to new position
        if (!this.isValidCoordinate(oldX, oldY) || !this.isValidCoordinate(newX, newY)) {
            console.warn("Invalid coordinates for moveMonster.");
            return false;
        }
        const monsterToMove = this.getMonsterAt(oldX, oldY);
        if (!monsterToMove) {
            console.warn(`No monster at (${oldX},${oldY}) to move.`);
            return false;
        }
        this.grid[oldY][oldX] = null;                          // Remove from old position
        this.setMonsterAt(newX, newY, monsterToMove);          // Place it in the new position

        return true;
    }

    isValidCoordinate(x, y) {
        // Check if (x, y) is inside the board boundaries
        return x >= 0 && x < this.size && y >= 0 && y < this.size;
    }

    getGridState() {
        // Return a simplified version of the board (only id, type, owner)
        return this.grid.map(row =>
            row.map(monsterInstance =>
                monsterInstance ? {
                    id: monsterInstance.id,
                    type: monsterInstance.type,
                    owner: monsterInstance.ownerId
                } : null
            )
        );
    }
}

module.exports = Board; // Export this class so we can use it in other files