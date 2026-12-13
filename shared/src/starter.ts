export const entrySource = `import { Application } from 'pixi.js';
import { drawOrbit } from './orbit';

// Move the pointer to tilt the galaxy.
const speed = 0.006;
const stars = 1800;

const app = new Application();
await app.init({
    resizeTo: window,
    background: '#09091f',
    antialias: true,
});
document.body.append(app.canvas);

let phase = 0;
app.ticker.add((timer) => {
    phase += speed * timer.deltaTime;
    drawOrbit(app, stars, phase);
});
`;

export const orbitSource = `export const color = 0xff428b;

import { Application, Sprite, Texture } from 'pixi.js';

const colors = [color, 0xff9e62, 0xffecb9, 0x9a70ff, 0x50dfff];

// Draw a soft point of light once, then share it between all the stars.
const glow = document.createElement('canvas');
glow.width = glow.height = 64;
const ctx = glow.getContext('2d')!;
const light = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
light.addColorStop(0, 'white');
light.addColorStop(0.12, '#ffffffdd');
light.addColorStop(0.35, '#ffffff35');
light.addColorStop(1, '#ffffff00');
ctx.fillStyle = light;
ctx.fillRect(0, 0, 64, 64);
const texture = Texture.from(glow);

const stars: Sprite[] = [];
let tilt = 0.6;
let target = tilt;
window.addEventListener('pointermove', (event) => {
    target = 0.15 + 0.8 * event.clientY / innerHeight;
});

export function drawOrbit(app: Application, count: number, phase: number) {
    const { width, height } = app.screen;
    const scale = Math.min(width, height) * 0.48;
    tilt += (target - tilt) * 0.05;
    app.stage.position.set(width / 2, height / 2);
    app.stage.rotation = -0.42;

    for (let i = 0; i < count; i++) {
        if (!stars[i]) {
            const star = app.stage.addChild(new Sprite(texture));
            star.anchor.set(0.5);
            star.blendMode = 'add';
            stars.push(star);
        }

        // Twist three arms around the center. Nearby stars orbit faster.
        const star = stars[i];
        const radius = (i / count) ** 0.7;
        const angle = i * 2 * Math.PI / 3 + radius * 6
            + phase / (0.45 + radius) + 0.28 * Math.sin(i * 71);
        const depth = Math.sin(angle);
        star.x = scale * radius * Math.cos(angle);
        star.y = scale * radius * (depth * tilt + 0.09 * Math.cos(i * 13));
        star.tint = colors[Math.floor(radius * colors.length)];
        star.scale.set((0.22 + 0.12 * depth) * (i % 23 ? 1 : 3));
        star.alpha = 0.72 + 0.28 * Math.sin(i + phase * 5);
    }
}
`;
