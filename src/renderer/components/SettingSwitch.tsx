import {useId,type ReactNode} from 'react';

/** A real checkbox with switch semantics and a full-size, explicitly labelled hit area. */
export function SettingSwitch({label,hint,checked,disabled,onChange}:{
  label:ReactNode;hint?:ReactNode;checked:boolean;disabled?:boolean;onChange:(checked:boolean)=>void;
}):JSX.Element{
  const id=useId();
  return <label className="setting-switch">
    <span className="setting-switch-copy">
      <span className="setting-switch-label" id={id+'-label'}>{label}</span>
      {hint&&<small id={id+'-hint'}>{hint}</small>}
    </span>
    <input type="checkbox" role="switch" checked={checked} disabled={disabled}
      aria-labelledby={id+'-label'} aria-describedby={hint?id+'-hint':undefined}
      onChange={e=>onChange(e.target.checked)}/>
  </label>;
}
