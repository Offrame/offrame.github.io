import { createApp } from 'vue'
import App from './App.vue'
import { watchNetwork } from './lib/network'
import './design/tokens.css'
import './design/base.css'

watchNetwork()
createApp(App).mount('#app')
