// ----------------------------------------------------------------------------------------------------------------------
// Player: a red block, moved with WASD or the arrow keys
// ----------------------------------------------------------------------------------------------------------------------
class Player extends Sprite {
	constructor(x, y) {
		super("assets/player.png");
		this.centerOrigin();
		this.setXY(x, y);
		this.speed = 0.3; // pixels per millisecond
		this.pickupSound = new Sound("assets/coin.wav");
	}

	update() {
		let dx = 0, dy = 0;
		if (Input.getKey(Key.LEFT) || Input.getKey(Key.A)) dx -= 1;
		if (Input.getKey(Key.RIGHT) || Input.getKey(Key.D)) dx += 1;
		if (Input.getKey(Key.UP) || Input.getKey(Key.W)) dy -= 1;
		if (Input.getKey(Key.DOWN) || Input.getKey(Key.S)) dy += 1;
		if (dx !== 0 && dy !== 0) { dx *= Math.SQRT1_2; dy *= Math.SQRT1_2; } // diagonal is not faster

		this.x += dx * this.speed * Time.deltaTime;
		this.y += dy * this.speed * Time.deltaTime;

		// stay inside the screen
		this.x = Utils.clamp(this.x, this.width / 2, this.game.width - this.width / 2);
		this.y = Utils.clamp(this.y, this.height / 2, this.game.height - this.height / 2);
	}

	onCollision(other) {
		if (other instanceof Coin) {
			other.destroy();
			this.pickupSound.play();
			this.game.coinPickedUp();
		}
	}
}

// ----------------------------------------------------------------------------------------------------------------------
// Coin: a yellow circle that pulses a little
// ----------------------------------------------------------------------------------------------------------------------
class Coin extends Sprite {
	constructor(x, y) {
		super("assets/coin.png");
		this.centerOrigin();
		this.setXY(x, y);
		this.phase = Math.random() * Math.PI * 2;
	}

	update() {
		this.scale = 1 + 0.08 * Math.sin(Time.time / 150 + this.phase);
	}
}

// ----------------------------------------------------------------------------------------------------------------------
// MyGame
// ----------------------------------------------------------------------------------------------------------------------
const ASSETS = [
	"assets/player.png",
	"assets/coin.png",
	"assets/coin.wav",
];

class MyGame extends Game {
	constructor() {
		super(800, 600, { background: "#000" });
		this.score = 0;

		// Loading screen: a canvas with a progress bar
		this.loadingScreen = new Canvas(400, 70, false);
		this.loadingScreen.setXY(200, 265);
		this.addChild(this.loadingScreen);

		preload(ASSETS, progress => this.drawLoadingScreen(progress), () => this.startLevel());
	}

	drawLoadingScreen(progress) {
		const g = this.loadingScreen.graphics;
		this.loadingScreen.clear();
		g.fillStyle = "#fff";
		g.font = "20px system-ui, sans-serif";
		g.textAlign = "center";
		g.fillText("Loading... " + Math.round(progress * 100) + "%", 200, 24);
		g.strokeStyle = "#fff";
		g.lineWidth = 2;
		g.strokeRect(1, 40, 398, 28);
		g.fillStyle = "#ffd200";
		g.fillRect(5, 44, 390 * progress, 20);
	}

	startLevel() {
		this.loadingScreen.destroy();

		this.player = new Player(400, 300);
		this.addChild(this.player);

		for (let i = 0; i < 5; i++) this.spawnCoin();

		this.hud = new Canvas(800, 40, false);
		this.addChild(this.hud);
		this.drawHud();
	}

	spawnCoin() {
		// a random place, not too close to the edge or to the player
		let x, y;
		do {
			x = Utils.random(40, this.width - 40);
			y = Utils.random(60, this.height - 40);
		} while (Math.hypot(x - this.player.x, y - this.player.y) < 120);
		// add it below the HUD, so the score stays on top
		this.addChildAt(new Coin(x, y), this.hud ? this.getChildIndex(this.hud) : this.getChildCount());
	}

	coinPickedUp() {
		this.score++;
		this.drawHud();
		this.spawnCoin();
	}

	drawHud() {
		const g = this.hud.graphics;
		this.hud.clear();
		g.fillStyle = "#fff";
		g.font = "20px system-ui, sans-serif";
		g.textBaseline = "middle";
		g.fillText("Coins: " + this.score, 16, 22);
		g.fillStyle = "#888";
		g.textAlign = "right";
		g.fillText("WASD or arrow keys", this.width - 16, 22);
		g.textAlign = "left";
	}
}

new MyGame().start();
