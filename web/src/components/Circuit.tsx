// Layered shield processor and etched traces, rendered locally at any density.
export function Circuit() {
  return <svg className="circuit" viewBox="0 0 490 162" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="edge"><stop stopColor="currentColor" stopOpacity=".05"/><stop offset=".5" stopColor="currentColor"/><stop offset="1" stopColor="currentColor" stopOpacity=".1"/></linearGradient>
      <linearGradient id="glass" x2="0" y2="1"><stop stopColor="var(--of-bg)"/><stop offset="1" stopColor="var(--of-surface-green)"/></linearGradient>
      <radialGradient id="halo"><stop stopColor="currentColor" stopOpacity=".35"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/></radialGradient>
      <pattern id="dots" width="11" height="11" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".75" fill="currentColor"/></pattern>
      <mask id="fade"><ellipse cx="277" cy="83" rx="243" ry="88" fill="url(#edge)"/></mask>
      <path id="board" d="M-78 0Q-82-3-76-6L-6-38Q0-41 6-38L76-6Q82-3 78 0L6 34Q0 37-6 34Z"/>
    </defs>
    <g mask="url(#fade)"><path d="M0 0h490v162H0Z" fill="url(#dots)" opacity=".4"/>
    {[1,-1].map(dir => <g key={dir} transform={`translate(287 86) scale(${dir} 1)`} stroke="currentColor" strokeWidth=".85">
      {[-3,-2,-1,0,1,2,3].map((i) => <g key={i} opacity={i === 0 || i === -2 ? .86 : .38} transform={`translate(${-Math.abs(i)*10},${i*7})`}>
        <path d={`M50 0h${47+i*3}l${Math.abs(i)*14+15} ${i*10}h105`}/>
        <circle cx={112+i*3+Math.abs(i)*14} cy={i*10} r="2" fill="currentColor"/>
      </g>)}
    </g>)}</g>
    <ellipse cx="287" cy="103" rx="141" ry="59" fill="url(#halo)"/>
    <g transform="translate(287 80)" stroke="currentColor">
      {[27,14,1].map((y,i) => <g key={y} transform={`translate(0 ${y})`} opacity={.36+i*.32}>
        <use href="#board" y="6" fill="var(--of-bg)"/><use href="#board" fill="url(#glass)"/>
        <use href="#board" transform="scale(.86)" strokeDasharray="2 3" opacity=".75"/>
        <path d="M-71 5v4m4-2v4m4-2v4M48 15l13-6" strokeWidth="2"/>
      </g>)}
      <ellipse rx="72" ry="40" fill="url(#halo)" stroke="none"/>
      <g transform="translate(0 -30)">
        <path d="M-33-21 0-34 33-21V1Q32 27 0 41-32 27-33 1Z" fill="url(#glass)" strokeWidth="2"/>
        <path d="M-28-18 0-29 28-18V0Q26 22 0 35-26 22-28 0Z" fill="url(#halo)" opacity=".7"/>
        <path d="M-8 0v-6a8 8 0 0 1 16 0v6" strokeWidth="3"/>
        <rect x="-14" y="-1" width="28" height="20" rx="4" fill="currentColor"/>
        <path d="M0 7v5" strokeLinecap="round" strokeWidth="4" stroke="var(--of-bg)"/>
      </g>
    </g>
    {[[134,58],[176,102],[384,40],[427,100],[217,32],[360,129],[196,76],[373,83]].map(([x,y]) => <g key={x}><circle cx={x} cy={y} r="9" fill="url(#halo)"/><circle cx={x} cy={y} r="1.8" fill="currentColor"/></g>)}
  </svg>
}
