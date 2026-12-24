import {auth} from '../social/firebase';
import {saveVisualFeature} from '../social/visualFeatures';
import {GlobalVisualControls} from './GlobalVisualControls';
export function GlobalVisualSettings():JSX.Element|null{
  return <GlobalVisualControls user={auth.currentUser} save={saveVisualFeature}/>;
}
