import { createApp } from 'vue';
import App from './App.vue';
import { keepOffline } from './offline';
import '@wts/render/ui.css';

createApp(App).mount('#app');
keepOffline();
