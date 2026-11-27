import { createContext, useContext } from 'react';

const PathContext = createContext<string[]>([]);
export const PathProvider = PathContext.Provider;
export const useBoardPath = () => useContext(PathContext);
