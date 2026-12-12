// GXPEngine for the web
// A small 2D engine with the same ideas as the C# GXPEngine: a Game, GameObjects in a parent-child hierarchy,
// Sprites, AnimationSprites, Canvases, Input, Time and Sound.
//
// Include it with <script src="gxpengine.js"></script> before your own game script. This works when
// index.html is opened directly from disk, so no web server is needed.
//
// The game works with a fixed *virtual* resolution (for example 800x600). The engine scales that to the
// browser window, so the game looks the same on every screen size. See the Game constructor for the options.

(function () {
"use strict";

const DEG = Math.PI / 180;

// ======================================================================================================================
// Matrix: 2D affine transform  [a c e]
//                              [b d f]
// ======================================================================================================================
class Matrix {
	constructor(a = 1, b = 0, c = 0, d = 1, e = 0, f = 0) {
		this.a = a; this.b = b; this.c = c; this.d = d; this.e = e; this.f = f;
	}
	static fromTransform(x, y, rotation, scaleX, scaleY) {
		const cs = Math.cos(rotation * DEG), sn = Math.sin(rotation * DEG);
		return new Matrix(cs * scaleX, sn * scaleX, -sn * scaleY, cs * scaleY, x, y);
	}
	multiply(m) {
		return new Matrix(
			this.a * m.a + this.c * m.b, this.b * m.a + this.d * m.b,
			this.a * m.c + this.c * m.d, this.b * m.c + this.d * m.d,
			this.a * m.e + this.c * m.f + this.e, this.b * m.e + this.d * m.f + this.f);
	}
	transformPoint(x, y) {
		return { x: this.a * x + this.c * y + this.e, y: this.b * x + this.d * y + this.f };
	}
	inverse() {
		const det = this.a * this.d - this.b * this.c;
		if (det === 0) return null; // e.g. scale 0: no inverse
		return new Matrix(this.d / det, -this.b / det, -this.c / det, this.a / det,
			(this.c * this.f - this.d * this.e) / det, (this.b * this.e - this.a * this.f) / det);
	}
}

// ======================================================================================================================
// Asset loading
// ======================================================================================================================
const _images = new Map(); // filename -> { image, loaded, promise }
const _pending = new Set(); // promises of assets that are still loading

function _track(promise) {
	_pending.add(promise);
	promise.then(() => _pending.delete(promise), () => _pending.delete(promise));
	return promise;
}

function _getImage(filename) {
	let entry = _images.get(filename);
	if (!entry) {
		const image = new Image();
		entry = { image, loaded: false, promise: null };
		entry.promise = _track(new Promise((resolve, reject) => {
			image.onload = () => { entry.loaded = true; resolve(image); };
			image.onerror = () => reject(new Error("Image " + filename + " cannot be found."));
		}));
		entry.promise.catch(() => {}); // the error is reported where it is awaited
		image.src = filename;
		_images.set(filename, entry);
	}
	return entry;
}

const AUDIO_EXTENSIONS = ["wav", "mp3", "ogg", "m4a", "aac", "flac"];

function _loadFile(filename) {
	const extension = filename.split(".").pop().toLowerCase();
	if (AUDIO_EXTENSIONS.includes(extension)) return _getSound(filename).promise;
	return _getImage(filename).promise;
}

/**
 * Loads a list of images and sounds in advance, so they appear immediately when you use them.
 *   onProgress(progress, loaded, total, filename) is called at the start (progress 0) and after each file,
 *                  with progress from 0 to 1. Use it to draw a loading bar, for example on a Canvas.
 *   onComplete()   is called when everything has loaded. Build your level there.
 * The game keeps drawing while loading (a browser cannot really block), and game.start() waits for it.
 *   preload(["assets/player.png", "assets/coin.wav"], progress => drawBar(progress), () => startLevel());
 * It also returns a Promise, if you prefer: preload(files).then(...)
 */
function preload(filenames, onProgress = null, onComplete = null) {
	const total = filenames.length;
	let loaded = 0;
	if (onProgress) onProgress(total === 0 ? 1 : 0, 0, total, null);
	const promise = _track(Promise.all(filenames.map(filename => _loadFile(filename).then(() => {
		loaded++;
		if (onProgress) onProgress(loaded / total, loaded, total, filename);
	}))).then(() => {
		if (onComplete) onComplete();
	}));
	promise.catch(_showLoadError);
	return promise;
}

function _showLoadError(error) {
	if (Game.main) {
		Game.main._showError(error);
		return;
	}
	// No game yet to show it in: show the problem on the page.
	const message = document.createElement("div");
	message.textContent = "Error: " + (error && error.message ? error.message : error);
	message.style.cssText = "position:fixed;inset:0;display:grid;place-items:center;color:#ff6b6b;" +
		"background:#000;font:18px system-ui,sans-serif;padding:24px;text-align:center";
	document.body.appendChild(message);
}

// ======================================================================================================================
// Time
// ======================================================================================================================
class Time {
	/** Milliseconds since the game started. */
	static time = 0;
	/** Milliseconds since the previous frame. Capped at 100 ms, so objects don't teleport after a pause or tab switch. */
	static deltaTime = 0;
	static _last = null;

	static _update(now) {
		if (Time._last === null) Time._last = now;
		Time.deltaTime = Math.min(100, now - Time._last);
		Time.time += Time.deltaTime;
		Time._last = now;
	}
}

// ======================================================================================================================
// Key: names for keys, e.g. Key.LEFT, Key.A, Key.SPACE, Key.D1, Key.F1
// (these are KeyboardEvent.code values, so they describe the key's position, independent of the keyboard layout)
// ======================================================================================================================
const Key = {
	LEFT: "ArrowLeft", RIGHT: "ArrowRight", UP: "ArrowUp", DOWN: "ArrowDown",
	SPACE: "Space", ENTER: "Enter", ESCAPE: "Escape", TAB: "Tab", BACKSPACE: "Backspace",
	LEFT_SHIFT: "ShiftLeft", RIGHT_SHIFT: "ShiftRight", LEFT_CTRL: "ControlLeft", RIGHT_CTRL: "ControlRight",
	LEFT_ALT: "AltLeft", RIGHT_ALT: "AltRight",
};
for (let c = 65; c <= 90; c++) Key[String.fromCharCode(c)] = "Key" + String.fromCharCode(c);
for (let n = 0; n <= 9; n++) Key["D" + n] = "Digit" + n;
for (let n = 1; n <= 12; n++) Key["F" + n] = "F" + n;
Object.freeze(Key);

// ======================================================================================================================
// Input
// ======================================================================================================================
class Input {
	static _down = new Set(); static _pressed = new Set(); static _released = new Set();
	static _mouseDown = new Set(); static _mousePressed = new Set(); static _mouseReleased = new Set();
	/** Mouse position in game coordinates (the virtual resolution), also when the game is scaled. */
	static mouseX = 0;
	static mouseY = 0;

	/** True while the key is held down. */
	static getKey(key) { return Input._down.has(key); }
	/** True only in the frame the key was pressed. */
	static getKeyDown(key) { return Input._pressed.has(key); }
	/** True only in the frame the key was released. */
	static getKeyUp(key) { return Input._released.has(key); }
	static anyKey() { return Input._down.size > 0; }
	static anyKeyDown() { return Input._pressed.size > 0; }

	/** button: 0 = left, 1 = middle, 2 = right */
	static getMouseButton(button) { return Input._mouseDown.has(button); }
	static getMouseButtonDown(button) { return Input._mousePressed.has(button); }
	static getMouseButtonUp(button) { return Input._mouseReleased.has(button); }

	static _attach(game) {
		const gameKeys = new Set([Key.LEFT, Key.RIGHT, Key.UP, Key.DOWN, Key.SPACE, Key.TAB]);
		window.addEventListener("keydown", e => {
			if (gameKeys.has(e.code)) e.preventDefault(); // don't scroll the page
			if (!e.repeat) Input._pressed.add(e.code);
			Input._down.add(e.code);
		});
		window.addEventListener("keyup", e => {
			Input._down.delete(e.code);
			Input._released.add(e.code);
		});
		window.addEventListener("blur", () => Input._down.clear()); // no stuck keys after switching windows
		const updateMouse = e => {
			const p = game._screenToGame(e.clientX, e.clientY);
			Input.mouseX = p.x; Input.mouseY = p.y;
		};
		game.canvas.addEventListener("pointermove", updateMouse);
		game.canvas.addEventListener("pointerdown", e => {
			updateMouse(e); Input._mouseDown.add(e.button); Input._mousePressed.add(e.button);
		});
		window.addEventListener("pointerup", e => {
			Input._mouseDown.delete(e.button); Input._mouseReleased.add(e.button);
		});
		game.canvas.addEventListener("contextmenu", e => e.preventDefault());
	}

	static _endFrame() {
		Input._pressed.clear(); Input._released.clear();
		Input._mousePressed.clear(); Input._mouseReleased.clear();
	}
}

// ======================================================================================================================
// Utils
// ======================================================================================================================
class Utils {
	/** Random float between min (inclusive) and max (exclusive). */
	static random(min, max) { return min + Math.random() * (max - min); }
	/** Random integer between min (inclusive) and max (exclusive). */
	static randomInt(min, max) { return Math.floor(min + Math.random() * (max - min)); }
	static clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
}

// ======================================================================================================================
// GameObject
// ======================================================================================================================
class GameObject {
	constructor() {
		this.name = this.constructor.name;
		this.x = 0;
		this.y = 0;
		/** Rotation in degrees, clockwise. */
		this.rotation = 0;
		this.scaleX = 1;
		this.scaleY = 1;
		this.visible = true;
		this._parent = null;
		this._children = [];
		this._destroyed = false;
	}

	/** The game this object belongs to. */
	get game() { return Game.main; }

	// ---- hierarchy -------------------------------------------------------------------------------------------------
	get parent() { return this._parent; }
	set parent(value) {
		if (value) value.addChild(this);
		else if (this._parent) this._parent.removeChild(this);
	}

	/** Adds a child (drawn on top of the other children). Adding an existing child moves it to the top. */
	addChild(child) { this.addChildAt(child, this._children.length); }

	addChildAt(child, index) {
		if (!(child instanceof GameObject)) throw new Error("addChild: " + child + " is not a GameObject.");
		if (child._destroyed) throw new Error("Destroyed game objects cannot be added to the game!");
		if (child === this || child.hasChild(this)) {
			throw new Error("Cannot add " + child.name + " as a child of " + this.name + ": that would create a loop.");
		}
		if (child._parent) child._parent._children.splice(child._parent._children.indexOf(child), 1);
		index = Utils.clamp(index, 0, this._children.length);
		this._children.splice(index, 0, child);
		child._parent = this;
	}

	removeChild(child) {
		const index = this._children.indexOf(child);
		if (index >= 0) {
			this._children.splice(index, 1);
			child._parent = null;
		}
	}

	/** Removes this object from its parent (without destroying it, so it can be added again). */
	remove() { if (this._parent) this._parent.removeChild(this); }

	/** A copy of the list of children. */
	getChildren() { return this._children.slice(); }
	getChildCount() { return this._children.length; }
	getChildIndex(child) { return this._children.indexOf(child); }
	setChildIndex(child, index) { this.addChildAt(child, index); }

	/** True if obj is this object, or one of its descendants. */
	hasChild(obj) {
		for (let current = obj; current; current = current._parent) if (current === this) return true;
		return false;
	}

	/** True if this object is part of the running game. */
	inHierarchy() {
		for (let current = this; current; current = current._parent) if (current === Game.main) return true;
		return false;
	}

	/** Finds the first descendant that is an instance of the given class (or a subclass of it). */
	findObjectOfType(type) {
		for (const child of this._children) {
			if (child instanceof type) return child;
			const found = child.findObjectOfType(type);
			if (found) return found;
		}
		return null;
	}

	findObjectsOfType(type, results = []) {
		for (const child of this._children) {
			if (child instanceof type) results.push(child);
			child.findObjectsOfType(type, results);
		}
		return results;
	}

	// ---- destroying -----------------------------------------------------------------------------------------------
	/** Removes this object and all its children from the game, permanently. Calls onDestroy once. */
	destroy() {
		if (this._destroyed) return;
		this._destroyed = true;
		this.remove();
		this.onDestroy();
		for (const child of this._children.slice()) child.destroy();
	}

	get isDestroyed() { return this._destroyed; }

	/** Override this to clean up (stop sounds, update a score, ...). */
	onDestroy() {}

	/** Destroys this object at the end of the current frame. */
	lateDestroy() { Game.main._lateDestroy.push(this); }
	/** Adds a child at the end of the current frame. */
	lateAddChild(child) { Game.main._lateAdd.push([this, child]); }
	/** Removes this object from its parent at the end of the current frame. */
	lateRemove() { Game.main._lateRemove.push(this); }

	// ---- the game loop calls these --------------------------------------------------------------------------------
	/** Override this: it is called every frame for every object in the game. */
	update() {}
	// To react to collisions, add a method onCollision(other) to your class. (Only objects with a collider collide.)

	// ---- transform -------------------------------------------------------------------------------------------------
	setXY(x, y) { this.x = x; this.y = y; }

	get scale() { return this.scaleX; }
	set scale(value) { this.scaleX = value; this.scaleY = value; }
	setScaleXY(scaleX, scaleY = scaleX) { this.scaleX = scaleX; this.scaleY = scaleY; }

	/** Moves in its own (rotated) direction: move(5, 0) moves 5 pixels "forward". */
	move(dx, dy) {
		const cs = Math.cos(this.rotation * DEG), sn = Math.sin(this.rotation * DEG);
		this.x += cs * dx - sn * dy;
		this.y += sn * dx + cs * dy;
	}
	/** Moves in the parent's directions, ignoring this object's rotation. */
	translate(dx, dy) { this.x += dx; this.y += dy; }
	turn(degrees) { this.rotation += degrees; }

	_localMatrix() { return Matrix.fromTransform(this.x, this.y, this.rotation, this.scaleX, this.scaleY); }

	_worldMatrix() {
		const local = this._localMatrix();
		return this._parent ? this._parent._worldMatrix().multiply(local) : local;
	}

	/** Converts a point from this object's local space to game space. */
	transformPoint(x, y) { return this._worldMatrix().transformPoint(x, y); }

	/** Converts a point from game space to this object's local space (null if the object has scale 0). */
	inverseTransformPoint(x, y) {
		const inverse = this._worldMatrix().inverse();
		return inverse ? inverse.transformPoint(x, y) : null;
	}

	// ---- collision -------------------------------------------------------------------------------------------------
	/** Collider rectangle in local space, or null if this object has no collider. Sprites override this. */
	_colliderBounds() { return null; }

	_worldCorners() {
		const b = this._colliderBounds();
		if (!b || b.width === 0 || b.height === 0) return null;
		const m = this._worldMatrix();
		return [m.transformPoint(b.x, b.y), m.transformPoint(b.x + b.width, b.y),
			m.transformPoint(b.x + b.width, b.y + b.height), m.transformPoint(b.x, b.y + b.height)];
	}

	/** True if the colliders of this object and other overlap (touching edges don't count). */
	hitTest(other) {
		if (other === this || this._destroyed || other._destroyed) return false;
		const a = this._worldCorners(), b = other._worldCorners();
		if (!a || !b) return false;
		return !_separated(a, b) && !_separated(b, a);
	}

	/** True if the point (in game coordinates) lies inside this object's collider. */
	hitTestPoint(x, y) {
		const b = this._colliderBounds();
		if (!b) return false;
		const local = this.inverseTransformPoint(x, y);
		if (!local) return false; // scale 0
		return local.x >= b.x && local.x < b.x + b.width && local.y >= b.y && local.y < b.y + b.height;
	}

	/** All objects in the game whose collider overlaps with this one. */
	getCollisions() {
		if (!Game.main) return [];
		return Game.main._colliders().filter(other => this.hitTest(other));
	}

	// ---- rendering -------------------------------------------------------------------------------------------------
	_render(ctx) {
		if (!this.visible) return;
		ctx.save();
		ctx.translate(this.x, this.y);
		if (this.rotation) ctx.rotate(this.rotation * DEG);
		if (this.scaleX !== 1 || this.scaleY !== 1) ctx.scale(this.scaleX, this.scaleY);
		// renderSelf gets its own save/restore, so its origin, mirroring and alpha don't affect the children:
		ctx.save();
		this.renderSelf(ctx);
		ctx.restore();
		for (const child of this._children) child._render(ctx);
		ctx.restore();
	}

	/** Override this to draw something yourself, using the canvas 2D context (already transformed to local space). */
	renderSelf(ctx) {}

	toString() { return "[" + this.name + "]"; }
}

// Separating axis test: true if there is an axis along an edge of quad a that separates the two quads.
function _separated(a, b) {
	for (const [p, q] of [[a[0], a[1]], [a[0], a[3]]]) {
		const ax = q.x - p.x, ay = q.y - p.y;
		const lengthSquared = ax * ax + ay * ay;
		let min = Infinity, max = -Infinity;
		for (const c of b) {
			const t = ((c.x - p.x) * ax + (c.y - p.y) * ay) / lengthSquared;
			min = Math.min(min, t); max = Math.max(max, t);
		}
		if (min >= 1 || max <= 0) return true;
	}
	return false;
}

// ======================================================================================================================
// Sprite
// ======================================================================================================================
class Sprite extends GameObject {
	/**
	 * image: a filename ("player.png"), or an image or canvas element.
	 * addCollider: false for things that never collide (backgrounds, text), which also saves time.
	 */
	constructor(image, addCollider = true) {
		super();
		this._hasCollider = addCollider;
		this._source = null;
		this._imageEntry = null;
		// Things to do as soon as the image has loaded (images load in the background):
		this._whenLoaded = [];
		if (typeof image === "string") {
			this.name = image;
			this._imageEntry = _getImage(image);
			this._source = this._imageEntry.image;
			if (!this._imageEntry.loaded) {
				this._imageEntry.promise.then(() => {
					for (const action of this._whenLoaded) action();
					this._whenLoaded = [];
				}, () => {});
			}
		} else if (image) {
			this._source = image;
		}
		/** 0 = invisible, 1 = fully visible. */
		this.alpha = 1;
		/** Tint color, like 0xFF0000 for red. 0xFFFFFF (white) means: no tint. */
		this.color = 0xFFFFFF;
		this._originX = 0;
		this._originY = 0;
		this._mirrorX = false;
		this._mirrorY = false;
		this._tintCache = null;
	}

	/** True when the image has been loaded (always true for a canvas). */
	get loaded() { return !this._imageEntry || this._imageEntry.loaded; }

	/** The image or canvas element. */
	get texture() { return this._source; }

	// Size of one frame in local (unscaled) pixels. AnimationSprite and Canvas override this.
	_frameWidth() { return this.loaded && this._source ? (this._source.naturalWidth || this._source.width) : 0; }
	_frameHeight() { return this.loaded && this._source ? (this._source.naturalHeight || this._source.height) : 0; }
	// Part of the source image to draw, in source pixels.
	_sourceRect() { return [0, 0, this._frameWidth(), this._frameHeight()]; }

	// Runs the action now if the image is loaded, otherwise as soon as it has loaded.
	_afterLoading(action) {
		if (this.loaded) action();
		else this._whenLoaded.push(action);
	}

	/**
	 * Width on screen (including scale). Setting it changes scaleX.
	 * (While the image is still loading, the width is 0. Setting it then is applied once the image has loaded.)
	 */
	get width() { return Math.abs(this._frameWidth() * this.scaleX); }
	set width(value) {
		this._afterLoading(() => {
			const frameWidth = this._frameWidth();
			if (frameWidth > 0) this.scaleX = (this.scaleX < 0 ? -1 : 1) * value / frameWidth;
		});
	}
	get height() { return Math.abs(this._frameHeight() * this.scaleY); }
	set height(value) {
		this._afterLoading(() => {
			const frameHeight = this._frameHeight();
			if (frameHeight > 0) this.scaleY = (this.scaleY < 0 ? -1 : 1) * value / frameHeight;
		});
	}

	/** Sets the point (in unscaled image pixels) that x, y, rotation and scale refer to. Default: top left. */
	setOrigin(x, y) { this._originX = x; this._originY = y; }
	/** Puts the origin in the center of the image (also when the image is still loading). */
	centerOrigin() { this._afterLoading(() => this.setOrigin(this._frameWidth() / 2, this._frameHeight() / 2)); }

	/** Flips the image horizontally and/or vertically, without moving it. */
	mirror(mirrorX, mirrorY) { this._mirrorX = mirrorX; this._mirrorY = mirrorY; }

	_colliderBounds() {
		if (!this._hasCollider) return null;
		return { x: -this._originX, y: -this._originY, width: this._frameWidth(), height: this._frameHeight() };
	}

	renderSelf(ctx) {
		const width = this._frameWidth(), height = this._frameHeight();
		if (width === 0 || height === 0 || this.alpha <= 0) return;
		const [sx, sy, sw, sh] = this._sourceRect();
		const source = this._tinted();
		ctx.globalAlpha = Math.min(1, this.alpha);
		ctx.translate(-this._originX + (this._mirrorX ? width : 0), -this._originY + (this._mirrorY ? height : 0));
		if (this._mirrorX || this._mirrorY) ctx.scale(this._mirrorX ? -1 : 1, this._mirrorY ? -1 : 1);
		ctx.drawImage(source, sx, sy, sw, sh, 0, 0, width, height);
	}

	// Returns the source, multiplied by this.color. Cached, unless the source is a canvas that may change.
	_tinted() {
		const color = this.color & 0xFFFFFF;
		if (color === 0xFFFFFF) return this._source;
		const isCanvas = this._source instanceof HTMLCanvasElement;
		if (!isCanvas && this._tintCache && this._tintCache.color === color) return this._tintCache.canvas;
		const w = this._source.naturalWidth || this._source.width, h = this._source.naturalHeight || this._source.height;
		const canvas = (this._tintCache && this._tintCache.canvas) || document.createElement("canvas");
		canvas.width = w; canvas.height = h;
		const ctx = canvas.getContext("2d");
		ctx.drawImage(this._source, 0, 0);
		ctx.globalCompositeOperation = "multiply";
		ctx.fillStyle = "#" + color.toString(16).padStart(6, "0");
		ctx.fillRect(0, 0, w, h);
		ctx.globalCompositeOperation = "destination-in"; // restore the original transparency
		ctx.drawImage(this._source, 0, 0);
		this._tintCache = { color, canvas };
		return canvas;
	}
}

// ======================================================================================================================
// AnimationSprite: a sprite sheet with frames in a grid (left to right, top to bottom)
// ======================================================================================================================
class AnimationSprite extends Sprite {
	constructor(filename, cols, rows, frames = cols * rows, addCollider = true) {
		super(filename, addCollider);
		this._cols = cols;
		this._rows = rows;
		this._totalFrames = frames;
		this._currentFrame = 0;
		this._startFrame = 0;
		this._cycleFrames = frames;
		/** Milliseconds per frame, used by animate(). */
		this.frameDuration = 100;
		this._animationTimer = 0;
	}

	get currentFrame() { return this._currentFrame; }
	get frameCount() { return this._totalFrames; }

	_frameWidth() { return this.loaded ? Math.floor(super._frameWidth() / this._cols) : 0; }
	_frameHeight() { return this.loaded ? Math.floor(super._frameHeight() / this._rows) : 0; }
	_sourceRect() {
		const w = this._frameWidth(), h = this._frameHeight();
		return [(this._currentFrame % this._cols) * w, Math.floor(this._currentFrame / this._cols) * h, w, h];
	}

	setFrame(frame) { this._currentFrame = Utils.clamp(Math.floor(frame), 0, this._totalFrames - 1); }

	/** Goes to the next frame of the current cycle (and back to the first frame of the cycle at the end). */
	nextFrame() {
		let frame = this._currentFrame + 1;
		if (frame >= this._startFrame + this._cycleFrames || frame < this._startFrame) frame = this._startFrame;
		this.setFrame(frame);
	}

	/** Limits the animation to the frames startFrame ... startFrame+numberOfFrames-1. */
	setCycle(startFrame, numberOfFrames = 1, frameDuration = this.frameDuration) {
		this._startFrame = Utils.clamp(Math.floor(startFrame), 0, this._totalFrames - 1);
		this._cycleFrames = Utils.clamp(Math.floor(numberOfFrames), 1, this._totalFrames - this._startFrame);
		this.frameDuration = frameDuration;
		if (this._currentFrame < this._startFrame || this._currentFrame >= this._startFrame + this._cycleFrames) {
			this.setFrame(this._startFrame);
		}
	}

	/** Call this in update(): it advances the animation based on time (so the speed doesn't depend on the frame rate). */
	animate(speed = 1) {
		this._animationTimer += Time.deltaTime * speed;
		while (this.frameDuration > 0 && this._animationTimer >= this.frameDuration) {
			this._animationTimer -= this.frameDuration;
			this.nextFrame();
		}
	}
}

// ======================================================================================================================
// Canvas: a sprite you can draw on with graphics (the browser's canvas 2D context: fillRect, fillText, drawImage, ...)
// ======================================================================================================================
class Canvas extends Sprite {
	/** The canvas is drawn at this many pixels per game pixel, so text stays sharp when the game is scaled up. */
	static resolution = 2;

	/**
	 * new Canvas(width, height) for an empty canvas, or new Canvas("image.png") to start with an image
	 * (the canvas gets its own copy, so drawing on it doesn't change other sprites).
	 */
	constructor(widthOrFilename, height, addCollider = true) {
		const element = document.createElement("canvas");
		super(element, addCollider);
		this._resolution = Canvas.resolution;
		this.graphics = element.getContext("2d");
		if (typeof widthOrFilename === "string") {
			this.name = widthOrFilename;
			this._setSize(0, 0);
			const entry = _getImage(widthOrFilename);
			entry.promise.then(image => {
				this._setSize(image.naturalWidth, image.naturalHeight);
				this.graphics.drawImage(image, 0, 0);
			});
		} else {
			this.name = widthOrFilename + "x" + height;
			this._setSize(widthOrFilename, height);
		}
	}

	_setSize(width, height) {
		this._width = width;
		this._height = height;
		this._source.width = Math.ceil(width * this._resolution);
		this._source.height = Math.ceil(height * this._resolution);
		// Draw in game pixels: the extra resolution is handled here.
		this.graphics.setTransform(this._resolution, 0, 0, this._resolution, 0, 0);
	}

	_frameWidth() { return this._width; }
	_frameHeight() { return this._height; }
	_sourceRect() { return [0, 0, this._source.width, this._source.height]; }

	/** Clears the canvas (makes it transparent), or fills it with a color, like "#000" or "rgba(0,0,0,0.5)". */
	clear(color = null) {
		this.graphics.clearRect(0, 0, this._width, this._height);
		if (color !== null) {
			this.graphics.fillStyle = color;
			this.graphics.fillRect(0, 0, this._width, this._height);
		}
	}
}

// ======================================================================================================================
// Sound (uses the browser's <audio> element, so it also works when index.html is opened directly from disk)
// ======================================================================================================================
const _sounds = new Map(); // filename -> { audio, promise }

function _getSound(filename) {
	let entry = _sounds.get(filename);
	if (!entry) {
		const audio = new Audio();
		audio.preload = "auto";
		entry = { audio, promise: null };
		entry.promise = _track(new Promise((resolve, reject) => {
			audio.addEventListener("canplaythrough", () => resolve(audio), { once: true });
			audio.addEventListener("error", () => reject(new Error("Sound file not found: " + filename)), { once: true });
			// Some browsers (e.g. on iPhone) don't preload sound before the player taps the page:
			// don't let that block the game, the sound will still load when it is played.
			setTimeout(() => resolve(audio), 3000);
		}));
		entry.promise.catch(() => {}); // the error is reported where it is awaited
		audio.src = filename;
		audio.load();
		_sounds.set(filename, entry);
	}
	return entry;
}

class Sound {
	constructor(filename, looping = false) {
		this.filename = filename;
		this.looping = looping;
		this._entry = _getSound(filename);
		this._entry.promise.catch(error => console.error(error.message));
	}

	/** Plays the sound and returns its SoundChannel (to stop it or change the volume). */
	play(paused = false, volume = 1) {
		return new SoundChannel(this, paused, volume);
	}
}

class SoundChannel {
	constructor(sound, paused, volume) {
		// A copy of the audio element, so the same sound can play several times at once:
		this._audio = sound._entry.audio.cloneNode();
		this._audio.loop = sound.looping;
		this._audio.volume = Utils.clamp(volume, 0, 1);
		this._stopped = false;
		this._ended = false;
		this._audio.addEventListener("ended", () => { this._ended = true; });
		if (!paused) this._play();
	}

	_play() {
		const result = this._audio.play();
		if (result) result.catch(() => {}); // e.g. before the player interacted with the page
	}

	stop() {
		this._stopped = true;
		this._audio.pause();
	}

	/** True until the sound has finished or was stopped. (A paused sound counts as playing.) */
	get isPlaying() { return !this._stopped && !this._ended; }

	get isPaused() { return this.isPlaying && this._audio.paused; }
	set isPaused(paused) {
		if (!this.isPlaying) return;
		if (paused) this._audio.pause();
		else this._play();
	}

	/** 0 = silent, 1 = normal (the maximum). */
	get volume() { return this._audio.volume; }
	set volume(value) { this._audio.volume = Utils.clamp(value, 0, 1); }
}

// ======================================================================================================================
// Game
// ======================================================================================================================
class Game extends GameObject {
	/** The running game. */
	static main = null;

	/**
	 * width, height: the virtual resolution. All game coordinates use this, whatever the size of the window.
	 * Options:
	 *   scaleMode:    "fit"     (default) scale as large as possible, keep the aspect ratio, black bars on the sides
	 *                 "integer" like fit, but only whole scale factors (2x, 3x, ...): best for pixel art
	 *                 "stretch" fill the whole window, the image gets distorted if the aspect ratio differs
	 *   pixelArt:     true = no smoothing when scaling, so pixels stay sharp (default false)
	 *   background:   color of the game area (default "#000")
	 *   clickToStart: true (default) = wait for a click or key press before starting. Browsers only allow sound
	 *                 after the player interacted with the page, and the game needs focus for keyboard input.
	 *   parent:       the HTML element to put the game in (default: the whole page)
	 */
	constructor(width, height, options = {}) {
		super();
		if (Game.main) throw new Error("Only one Game instance can be created.");
		Game.main = this;
		this.width = width;
		this.height = height;
		this.scaleMode = options.scaleMode || "fit";
		this.pixelArt = options.pixelArt || false;
		this.background = options.background || "#000";
		this.clickToStart = options.clickToStart !== false;

		this._lateAdd = [];
		this._lateDestroy = [];
		this._lateRemove = [];
		this._started = false;
		this._readyToBegin = false;
		this._running = false;
		this._error = null;
		this._view = { scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0 };

		const parent = options.parent || document.body;
		this.canvas = document.createElement("canvas");
		this.canvas.tabIndex = 0;
		this.canvas.style.cssText = "display:block;width:100%;height:100%;outline:none;touch-action:none";
		if (parent === document.body) {
			document.documentElement.style.cssText += ";height:100%;background:#000";
			document.body.style.cssText += ";margin:0;height:100%;overflow:hidden;background:#000";
		}
		parent.appendChild(this.canvas);
		this._context = this.canvas.getContext("2d");
		new ResizeObserver(() => this._resize()).observe(this.canvas);
		this._resize();
		Input._attach(this);
	}

	/** Starts the game loop (after loading all images and sounds that were created so far). */
	start() {
		if (this._running) return;
		this._running = true;
		this._waitForLoading().then(() => {
			this._readyToBegin = true;
			if (!this.clickToStart) this._begin();
			else {
				const begin = () => {
					window.removeEventListener("keydown", begin);
					this.canvas.removeEventListener("pointerdown", begin);
					this._begin();
				};
				window.addEventListener("keydown", begin);
				this.canvas.addEventListener("pointerdown", begin);
			}
		}, error => this._showError(error));
		const frame = now => {
			if (!this._running) return;
			if (this._error) {
				// Keep drawing the error (a resized canvas is cleared by the browser), but don't run the game anymore:
				this._renderError();
			} else {
				try {
					this._step(now);
				} catch (error) {
					this._showError(error);
				}
			}
			requestAnimationFrame(frame);
		};
		requestAnimationFrame(frame);
	}

	// Waits until all images and sounds that are loading have loaded (also ones that started loading meanwhile).
	_waitForLoading() {
		if (_pending.size === 0) return Promise.resolve();
		return Promise.all([..._pending]).then(() => this._waitForLoading());
	}

	/** Stops the game loop. */
	stop() { this._running = false; }

	_begin() {
		this._started = true;
		this.canvas.focus();
		Input._pressed.clear(); // the key that started the game doesn't count as game input
	}

	_resize() {
		const dpr = window.devicePixelRatio || 1;
		const cssWidth = this.canvas.clientWidth, cssHeight = this.canvas.clientHeight;
		this.canvas.width = Math.max(1, Math.round(cssWidth * dpr));
		this.canvas.height = Math.max(1, Math.round(cssHeight * dpr));
		let scaleX = cssWidth / this.width, scaleY = cssHeight / this.height;
		if (this.scaleMode !== "stretch") {
			let scale = Math.min(scaleX, scaleY);
			if (this.scaleMode === "integer" && scale >= 1) scale = Math.floor(scale);
			scaleX = scaleY = scale;
		}
		this._view = {
			scaleX, scaleY,
			offsetX: (cssWidth - this.width * scaleX) / 2,
			offsetY: (cssHeight - this.height * scaleY) / 2,
		};
	}

	_screenToGame(clientX, clientY) {
		const rect = this.canvas.getBoundingClientRect();
		const v = this._view;
		return { x: (clientX - rect.left - v.offsetX) / v.scaleX, y: (clientY - rect.top - v.offsetY) / v.scaleY };
	}

	_step(now) {
		Time._update(now);
		if (this._started) {
			// Update: every object in the game, in drawing order. Objects that are destroyed or removed
			// during this loop are skipped; objects added during the loop are updated from the next frame on.
			for (const obj of this._allObjects()) {
				if (!obj._destroyed && obj.inHierarchy()) obj.update();
			}
			this._checkCollisions();
			this._processLateCalls();
			Input._endFrame();
		}
		this._renderFrame();
	}

	_allObjects(root = this, list = []) {
		list.push(root);
		for (const child of root._children) this._allObjects(child, list);
		return list;
	}

	_colliders() {
		return this._allObjects().filter(obj => obj._colliderBounds() !== null);
	}

	_checkCollisions() {
		const colliders = this._colliders();
		for (const obj of colliders) {
			if (typeof obj.onCollision !== "function") continue;
			for (const other of colliders) {
				if (obj._destroyed) break;
				if (other !== obj && !other._destroyed && obj.inHierarchy() && other.inHierarchy() && obj.hitTest(other)) {
					obj.onCollision(other);
				}
			}
		}
	}

	_processLateCalls() {
		for (let safety = 0; safety < 100; safety++) {
			if (!this._lateAdd.length && !this._lateDestroy.length && !this._lateRemove.length) return;
			const adds = this._lateAdd.splice(0), destroys = this._lateDestroy.splice(0), removes = this._lateRemove.splice(0);
			for (const [parent, child] of adds) parent.addChild(child);
			for (const obj of destroys) obj.destroy();
			for (const obj of removes) obj.remove();
		}
	}

	_renderFrame() {
		const ctx = this._context, v = this._view, dpr = window.devicePixelRatio || 1;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.globalAlpha = 1;
		ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
		ctx.setTransform(v.scaleX * dpr, 0, 0, v.scaleY * dpr, v.offsetX * dpr, v.offsetY * dpr);
		ctx.save();
		ctx.beginPath();
		ctx.rect(0, 0, this.width, this.height);
		ctx.clip();
		ctx.fillStyle = this.background;
		ctx.fillRect(0, 0, this.width, this.height);
		ctx.imageSmoothingEnabled = !this.pixelArt;
		this._render(ctx);
		// While loading, the game's own loading screen (if any) stays visible. After that, ask for a click:
		if (!this._started && this._readyToBegin) this._drawMessage(ctx, "Click or press a key to start");
		ctx.restore();
	}

	_drawMessage(ctx, text, color = "#fff") {
		ctx.save();
		ctx.globalAlpha = 1;
		ctx.fillStyle = "rgba(0,0,0,0.6)";
		ctx.fillRect(0, 0, this.width, this.height);
		ctx.fillStyle = color;
		ctx.font = Math.round(Math.max(14, this.height / 24)) + "px system-ui, sans-serif";
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		const lines = String(text).split("\n");
		lines.forEach((line, i) => ctx.fillText(line, this.width / 2, this.height / 2 + (i - (lines.length - 1) / 2) * this.height / 18));
		ctx.restore();
	}

	// Stops the game and shows the error on screen (only the first error: the others are usually caused by it).
	_showError(error) {
		if (this._error) return;
		this._error = error;
		console.error(error);
		this._renderError();
	}

	_renderError() {
		const ctx = this._context, v = this._view, dpr = window.devicePixelRatio || 1;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
		ctx.setTransform(v.scaleX * dpr, 0, 0, v.scaleY * dpr, v.offsetX * dpr, v.offsetY * dpr);
		const error = this._error;
		this._drawMessage(ctx, "Error: " + (error && error.message ? error.message : error) + "\n(see the console for details)", "#ff6b6b");
	}
}

// The public parts of the engine, available in your game scripts:
Object.assign(window, { Game, GameObject, Sprite, AnimationSprite, Canvas, Sound, SoundChannel, Input, Key, Time, Utils, preload });
})();
