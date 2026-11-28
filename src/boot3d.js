// Bridges the three.js stage (an ES module bundled by Vite) to the classic scripts in public/js.
import { createStage } from './stage3d.js';

window.Stage3D = { create: createStage };
window.dispatchEvent(new Event('stage3d-ready'));
