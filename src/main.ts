import { createApp } from 'vue'
import App from './App.vue'
import { bringHeic } from './heic/heic'
import { watchNetwork } from './lib/network'
import { watchVersions } from './lib/version'
import { watchPicking } from './ui/picking'
import './design/tokens.css'
import './design/base.css'
import './design/parts.css'

watchNetwork()
watchPicking()
createApp(App).mount('#app')
void watchVersions()
// When there is nothing else to do
setTimeout(() => void bringHeic(), 6000)
