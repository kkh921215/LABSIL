import { defineConfig } from 'vite';

// 상대 경로로 빌드해서 GitHub Pages(/LABSIL/) 같은 하위 경로에서도 동작하게 함
export default defineConfig({ base: './' });
