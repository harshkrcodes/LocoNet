import { createContext, useContext } from 'react';
import { useWebRTC } from '../hooks/useWebRTC';
import CallModal from '../components/CallModal.jsx';

const CallContext = createContext(null);

/** Mounted once for logged-in users so incoming calls ring on every page. */
export function CallProvider({ children }) {
  const call = useWebRTC();
  return (
    <CallContext.Provider value={call}>
      {children}
      <CallModal call={call} />
    </CallContext.Provider>
  );
}

export function useCall() {
  const ctx = useContext(CallContext);
  if (!ctx) throw new Error('useCall must be used inside <CallProvider>');
  return ctx;
}
