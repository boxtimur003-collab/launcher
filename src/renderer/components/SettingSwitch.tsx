import {useId,type ReactNode} from 'react';
import {Settings2,type LucideIcon} from 'lucide-react';

/** A real checkbox with switch semantics and a full-size, explicitly labelled hit area. */
export function SettingSwitch({label,hint,icon:Icon=Settings2,checked,disabled,onChange}:{
  label:ReactNode;hint?:ReactNode;icon?:LucideIcon;checked:boolean;disabled?:boolean;onChange:(checked:boolean)=>void;
}):JSX.Element{
  const id=useId();
  return <label className="setting-switch">
    <span className="setting-switch-copy setting-switch-with-icon">
      <span className="setting-switch-icon" aria-hidden="true"><Icon size={19} strokeWidth={1.8} focusable="false"/></span>
      <span className="setting-switch-detail"><span className="setting-switch-label" id={id+'-label'}>{label}</span>
      {hint&&<small id={id+'-hint'}>{hint}</small>}</span>
    </span>
    <input type="checkbox" role="switch" checked={checked} disabled={disabled}
      aria-labelledby={id+'-label'} aria-describedby={hint?id+'-hint':undefined}
      onChange={e=>onChange(e.target.checked)}/>
  </label>;
}
