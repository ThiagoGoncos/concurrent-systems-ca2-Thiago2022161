class Board {
    constructor(size) {
        this.size = size;
        this.grid = []; 
        this.initialize();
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
            if (monster && typeof monster.setPosition === 'function') {
                monster.setPosition(x,y); 
            }
            return true;
        }
        return false; 
    }

    removeMonsterAt(x, y) {
        if (this.isValidCoordinate(x, y)) {
            const monster = this.grid[y][x];
            this.grid[y][x] = null;
            return monster;
        }
        return null;
    }

    moveMonster(oldX, oldY, newX, newY) {
        if (!this.isValidCoordinate(oldX, oldY) || !this.isValidCoordinate(newX, newY)) {
            return false; 
        }
        const monsterToMove = this.getMonsterAt(oldX, oldY);
        if (!monsterToMove) {
            return false;
        }
        this.grid[oldY][oldX] = null; 
        this.setMonsterAt(newX, newY, monsterToMove); 
        return true;
    }

    isValidCoordinate(x, y) {
        return x >= 0 && x < this.size && y >= 0 && y < this.size;
    }

    getGridState() {
        return this.grid.map(row =>
            row.map(monster =>
                monster ? { type: monster.type, owner: monster.ownerId, id: monster.id } : null
            )
        );
    }
}

module.exports = Board;
