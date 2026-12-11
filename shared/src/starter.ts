export const entrySource = `import { Application } from 'pixi.js';
import { drawOrbit } from './orbit';

// Change the speed or number of rings.
const speed = 0.016;
const rings = 72;

const app = new Application();
await app.init({
    resizeTo: window,
    background: '#21091e',
    antialias: true,
});
document.body.append(app.canvas);

let phase = 0;
app.ticker.add((timer) => {
    phase += speed * timer.deltaTime;
    drawOrbit(app, rings, phase);
});
`;

export const orbitSource = `export const color = 0xff428b;

import { Application, Color, Graphics } from 'pixi.js';

const mesh = new Graphics();
let lastCount = 0;

export function drawOrbit(app: Application, count: number, phase: number) {
    if (!mesh.parent) app.stage.addChild(mesh);

    // Trace a family of closed curves around a twisted torus.
    if (lastCount !== count) {
        mesh.clear();
        for (let ring = 0; ring < count; ring++) {
            const twist = 2 * Math.PI * ring / count;
            const warm = (1 + Math.cos(twist)) / 2;
            const light = 0.83 * warm ** 3;
            const base = new Color(color);
            const tint = new Color([
                base.red * (1 - light) + light,
                base.green * (1 - light) + 0.73 * light,
                base.blue * (1 - light) + 0.32 * light,
            ]);
            for (let i = 0; i <= 128; i++) {
                const t = 2 * Math.PI * i / 128;
                const tube = 3 * t + twist;
                const radius = 1 + 0.43 * Math.cos(tube);
                const x = radius * Math.cos(t);
                const y = 0.66 * radius * Math.sin(t) + 0.42 * Math.sin(tube);
                if (i === 0) mesh.moveTo(x, y);
                else mesh.lineTo(x, y);
            }
            mesh.stroke({ color: tint, width: 0.006, alpha: 0.88 });
        }
        lastCount = count;
    }

    const { width, height } = app.screen;
    mesh.position.set(width / 2, height / 2);
    mesh.scale.set(Math.min(width * 0.31, height * 0.34));
    mesh.rotation = 0.12 * Math.sin(phase);
    mesh.skew.x = 0.12 * Math.cos(phase);
}
`;
