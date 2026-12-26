/** QA-only data root. No production paths, app config, Firebase, updater or profile. */
import {app} from 'electron';
import {assertQaInvocation} from './qaGuard';
assertQaInvocation();
export const dataDir=app.getPath('userData');
