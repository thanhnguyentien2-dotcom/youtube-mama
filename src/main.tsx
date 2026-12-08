import { render } from 'preact';
import { App } from './App.tsx';
import { setupAutoUpdate } from './lib/update.ts';
import { enableTouchActive } from './lib/motion.ts';
import './styles.css';

render(<App />, document.getElementById('app')!);

setupAutoUpdate();
enableTouchActive();
