# 🎮 Monster Mayhem

A web-based multiplayer board game developed for the **Concurrent Systems (CA2)** module at **CCT College Dublin**.

## 📌 Overview

**Monster Mayhem** is a real-time, turn-based strategy game for two players. Each player controls 10 monsters—vampires 🧛, werewolves 🐺, and ghosts 👻—and competes on a 10x10 grid to eliminate the opponent's monsters. The game is inspired by classic arcade visuals and uses WebSockets for real-time communication.

## 🧩 Features

- 👾 **Multiplayer gameplay** using WebSocket (via `ws` and `Node.js`)
- ⏱️ **Turn-based monster movement** with specific rules for diagonal and straight-line paths
- 💥 **Combat resolution system** based on monster types
- ♻️ **Multiple games running concurrently** using unique game IDs
- 📊 **Real-time player stats** (wins, losses, games played)
- 🎨 **Arcade-style UI** using HTML/CSS with a retro-gamer theme
- 🧠 **Client-side validations** for movement, placement, and turn restrictions
- 📜 **Game log & feedback system** during the match

## ⚙️ Technologies Used

| Layer         | Technologies                                   |
|---------------|------------------------------------------------|
| Frontend      | HTML, CSS (custom styling), JavaScript (ES6)   |
| Backend       | Node.js, `ws` (WebSocket server), custom game logic |
| Concurrency   | Each game handled as an isolated instance via ID |
| Tools         | Visual Studio Code, GitHub Classroom, npm      |

## 🧠 Game Mechanics

- Each player starts with **10 monsters**.
- Monsters are placed only on their starting edge at the beginning.
- Players **take turns** to move up to 5 monsters per round.
- Moves can be vertical, horizontal (max 3 steps), or diagonal (max 2 steps).
- Monsters **fight** when landing on a cell occupied by the opponent:
  - Vampire 🧛 beats Ghost 👻
  - Ghost 👻 beats Werewolf 🐺
  - Werewolf 🐺 beats Vampire 🧛
  - Same types eliminate each other

## 📁 Project Structure

├── server.js # WebSocket game server
├── client.js # Game client logic and UI handling
├── board.js # Grid and position logic
├── game.js # Core game management and combat rules
├── player.js # Player model and turn tracking
├── monster.js # Monster class and type-specific properties
├── index.html # Main UI layout
├── style.css # Retro-style design (neon/arcade)
└── README.md # Project documentation

## ⚠️ AI Usage Disclosure

Some parts of the codebase were assisted using **ChatGPT** for game logic scaffolding. However:

- ❌ **No AI was used to write server or concurrency logic**
- ✅ All server-side WebSocket code and concurrency structures were implemented manually

See comments in each file for clear AI usage labels.

## 👤 Author

**Thiago Gonçalves da Costa**  
Student Number: 2022161  
[CCT College Dublin](https://www.cct.ie)

---s

> Created as part of the **Concurrent Systems** module (CA2 Assignment). All AI-assisted parts are clearly labeled and follow academic guidelines.

## Author 

This project was developed by **Thiago Goncalves da Costa** as part of the **Bachelor of Science in Computing and Information Technology** at **CCT College Dublin**.

During my studies, I used the institutional GitHub account associated with my student email:

2022161@student.cct.ie

Since institutional accounts and student emails may be deactivated after graduation, this repository was migrated to my personal GitHub account:

https://github.com/ThiagoGoncos

This ensures long-term preservation of the project, commit history, and academic work completed during the degree program.