import {createRoot} from 'react-dom/client';
import '@fontsource-variable/inter';
import '../src/renderer/styles/tokens.css';
import '../src/renderer/styles/app.css';
import '../src/renderer/styles/telegram.css';
import '../src/renderer/styles/styles.css';
import '../src/renderer/styles/theme-scenes.css';
import '../src/renderer/styles/theme-scenes-desktop.css';
import '../src/renderer/styles/overlay-surfaces.css';
import '../src/renderer/styles/attachment-fit.css';
import '../web/assets/setting-switch.css';
import '../web/assets/setting-row-icons.css';
import {applyThemeScene,loadThemeScene} from '../src/renderer/themeScene';
import {initializeFixture} from './stubs';
initializeFixture();applyThemeScene(loadThemeScene());
void (async()=>{
 const {SettingsPage}=new URLSearchParams(location.search).get('variant')==='baseline'?await import('../src/renderer/pages/Settings.baseline.qa'):await import('../src/renderer/pages/Settings');
 createRoot(document.getElementById('root')!).render(<div className="app"><header className="titlebar"><b style={{padding:12}}>Timor Launcher · QA — только синтетические настройки</b></header><div className="body"><aside className="sidebar"><nav><button className="nav-item">Главная</button><button className="nav-item">Сборки</button><button className="nav-item active">Настройки</button></nav></aside><main className="main"><SettingsPage/></main></div></div>);
})();
