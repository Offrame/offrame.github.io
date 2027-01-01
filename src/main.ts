import { createApp } from 'vue'
import App from './App.vue'
import { watchNetwork } from './lib/network'
import { watchVersions } from './lib/version'
import { watchPicking } from './ui/picking'
import './design/tokens.css'
import './design/base.css'

watchNetwork()
watchPicking()
createApp(App).mount('#app')
void watchVersions()
