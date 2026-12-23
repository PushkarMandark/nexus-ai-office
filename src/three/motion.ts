/** Whether the office stands still ("Disable animations"): nobody moves and nothing pulses. */
import { createContext, useContext } from 'react';

export const StillContext = createContext(false);
export const useStill = () => useContext(StillContext);
