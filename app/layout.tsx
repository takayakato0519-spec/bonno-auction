import type { ReactNode } from 'react';
import './style.css';
export const metadata={title:'煩悩オークション'};
export default function Layout({children}:{children:ReactNode}){return <html lang="ja"><body>{children}</body></html>;}
