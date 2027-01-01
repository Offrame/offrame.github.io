import { createApp } from 'vue'
import App from './App.vue'
import { watchNetwork } from './lib/network'
import { watchVersions } from './lib/version'
import './design/tokens.css'
import './design/base.css'

watchNetwork()
createApp(App).mount('#app')
void watchVersions()
