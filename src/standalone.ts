import { mount } from './remoteEntry.js';

const container = document.getElementById('converter');
if (!container) throw new Error('Missing converter container.');
mount(container);
