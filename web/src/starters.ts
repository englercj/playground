import {starterDocument} from '@pixi-playground/shared';

function scene(imports:string,body:string){
    return `import { Application${imports ? ', '+imports : ''} } from 'pixi.js';

const app = new Application();
await app.init({ resizeTo: window, background: '#151527', antialias: true });
document.body.append(app.canvas);

${body}
`;
}

const examples = {
    blank:scene('', '// Add your scene here.'),
    hello:scene('Text', `const greeting = new Text({
    text: 'Hello, PixiJS!',
    style: { fontSize: 46, fontWeight: 'bold', fill: '#ff87bc' },
});
greeting.anchor.set(0.5);
app.stage.addChild(greeting);

app.ticker.add(() => {
    greeting.position.set(app.screen.width / 2, app.screen.height / 2);
    greeting.rotation = Math.sin(app.ticker.lastTime / 600) * 0.15;
});`),
    bounce:scene('Graphics', `const radius = 32;
const ball = new Graphics().circle(0, 0, radius).fill(0xff428b);
ball.position.set(radius, radius);
app.stage.addChild(ball);

let dx = 4;
let dy = 3;
app.ticker.add(({ deltaTime }) => {
    ball.x += dx * deltaTime;
    ball.y += dy * deltaTime;
    if (ball.x < radius || ball.x > app.screen.width - radius) {
        dx = ball.x < radius ? Math.abs(dx) : -Math.abs(dx);
    }
    if (ball.y < radius || ball.y > app.screen.height - radius) {
        dy = ball.y < radius ? Math.abs(dy) : -Math.abs(dy);
    }
});`),
    paint:scene('Graphics', `// Drag to paint. Double-click to clear.
const ink = new Graphics();
app.stage.addChild(ink);
app.stage.eventMode = 'static';
app.stage.hitArea = app.screen;

const colors = [0xff4088, 0xffad48, 0x70efce, 0x947bff];
let stroke = 0;
app.stage.on('pointerdown', ({ global }) => {
    ink.moveTo(global.x, global.y);
    stroke++;
});
app.stage.on('pointermove', ({ global, buttons }) => {
    if (!buttons) return;
    ink.lineTo(global.x, global.y)
        .stroke({ width: 12, cap: 'round', color: colors[stroke % colors.length] });
    ink.moveTo(global.x, global.y);
});
app.canvas.addEventListener('dblclick', () => ink.clear());

const hint = new Graphics();
for (let i = 0; i < colors.length; i++) {
    hint.circle(24 + i * 28, 24, 9).fill(colors[i]);
}
app.stage.addChild(hint);`),
};

export function starterId(){
    const id=new URLSearchParams(location.search).get('starter');
    return id && Object.hasOwn(examples,id) ? id as keyof typeof examples : null;
}

export function newDocument(){
    const doc=starterDocument(),id=starterId();
    if(id)doc.files={[doc.entry]:examples[id]};
    return doc;
}
