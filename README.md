# GXPEngine-web

**[▶ Play the demo](https://acdh2.github.io/GXPEngine-web/)**: walk with WASD or the arrow keys and collect the coins.

A small 2D game engine for the browser, based on the ideas of the C# GXPEngine: you create a `Sprite`, add it with `addChild`, and write its behavior in `update()`. No build step, no server, no installation: open `index.html` and the game runs.

```js
class Player extends Sprite {
	constructor() {
		super("assets/player.png");
		this.centerOrigin();
		this.setXY(400, 300);
	}

	update() {
		if (Input.getKey(Key.LEFT)) this.x -= 4;
		if (Input.getKey(Key.RIGHT)) this.x += 4;
	}
}

class MyGame extends Game {
	constructor() {
		super(800, 600);
		this.addChild(new Player());
	}
}

new MyGame().start();
```

## Getting started

1. Download or clone this repository.
2. Double-click `index.html`.
3. Click in the game and walk with WASD or the arrow keys to collect coins.

Write your own game in `game.js`. Put images and sounds in the `assets` folder.

## What's included

| Part | What it does |
| --- | --- |
| `Game` | The window and the game loop. Uses a fixed virtual resolution that is scaled to any screen. |
| `GameObject` | The base of everything: position, rotation, scale, and a parent-child hierarchy with `addChild`. |
| `Sprite` | An image, with `alpha`, `color` (tint), `setOrigin`, `centerOrigin` and `mirror`. |
| `AnimationSprite` | A sprite sheet with frames, with `setCycle` and `animate()` (time-based, not per frame). |
| `Canvas` | A sprite you draw on with `graphics`: text, shapes, lines. Text stays sharp when scaled. |
| `Sound` / `SoundChannel` | Play, stop and pause sounds, and change their volume. |
| `Input` / `Key` | Keyboard (`getKey`, `getKeyDown`, `getKeyUp`) and mouse, in game coordinates. |
| `Time` | `Time.time` and `Time.deltaTime` in milliseconds. |
| `preload` | Loads images and sounds in advance, with a callback for the progress (for a loading bar). |
| `Utils` | `random`, `randomInt` and `clamp`. |

## Scaling

You choose one resolution, for example `super(800, 600)`. All coordinates in your game, including the mouse position, are in those pixels. The engine scales it to the window:

```js
super(800, 600, { scaleMode: "fit" });
```

- `"fit"` (default): as large as possible, with black bars when the aspect ratio doesn't match.
- `"integer"`: whole scale factors only (2×, 3×), best for pixel art. Combine with `pixelArt: true`.
- `"stretch"`: fills the whole window, even if that distorts the image.

## Loading with a loading bar

Browsers load images in the background. `preload` loads everything in advance and reports the progress:

```js
const ASSETS = ["assets/player.png", "assets/coin.png", "assets/coin.wav"];

preload(ASSETS, progress => this.drawLoadingBar(progress), () => this.startLevel());
```

`progress` runs from 0 to 1. The last callback is called when everything has loaded, and `game.start()` waits for it too. Without `preload` it works as well: sprites then load their own image.

## Collisions

Give a class an `onCollision(other)` method. It is called every frame for every object it overlaps with:

```js
onCollision(other) {
	if (other instanceof Coin) other.destroy();
}
```

Sprites have a collider by default. For backgrounds and text you can turn it off: `new Sprite("bg.png", false)` or `new Canvas(800, 40, false)`.

## Good to know

- Browsers only play sound after the player has clicked or pressed a key. That's why the game starts with "Click or press a key to start". To start the game immediately instead, pass `clickToStart: false` in the options of your game's `super` call:

  ```js
  class MyGame extends Game {
  	constructor() {
  		super(800, 600, { clickToStart: false });
  	}
  }
  ```

  The game then starts as soon as everything has loaded. Sound stays silent until the player's first click or key press, and the keyboard only works once the page has focus (when the game is embedded in another page, the player may need to click it first).
- In JavaScript, `this.` is required, where C# leaves it implicit.
- An error in your code, or a file that can't be found, is shown in red in the game. Details are in the browser console (F12, or ⌥⌘I on a Mac).

## License

MIT, see [LICENSE](LICENSE).
