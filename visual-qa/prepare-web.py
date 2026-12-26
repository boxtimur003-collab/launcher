from pathlib import Path
import hashlib,json
r=Path(__file__).resolve().parent.parent;src=(r/'web/assets/chat-tc2.js').read_text();a=src.index('function TcTurnRelayCheck(){');b=src.index('function useTcServicePreview()',a);assert b>a
body=src[a:b]
assert 'tcRelayTest' in body and 'tcRelayOwner' in body and 'Yr.currentUser' in body
imports="""import React from 'react';
import {useTurn,auth,current} from './synthetic';
import {canRunTurnSelfTest as tcRelayOwner,selfTestServers as tcRelayServers,testTurnRelay as tcRelayTest,turnTestLabel as tcRelayLabel} from '../web/assets/turn-selftest.mjs';
const te=React,tcH=React.createElement,k9=useTurn,Yr=auth,tcIsAdmin=()=>current().isAdmin;
"""
(r/'visual-qa/web-entry.tsx').write_text(imports+body+'\nexport {TcTurnRelayCheck};\n')
