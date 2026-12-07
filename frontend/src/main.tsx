import { createRoot } from 'react-dom/client'
import App from './App'
import SalaPublica from './SalaPublica'
import './estilos.css'

const esSalaPublica = ['/sala', '/sala/'].includes(window.location.pathname)
createRoot(document.getElementById('root')!).render(esSalaPublica ? <SalaPublica /> : <App />)
