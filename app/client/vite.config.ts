import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // Порт вынесен из диапазона 5173-5176: там уже тесно, и Vite при занятом
    // порте молча шагает вверх, занимая соседний.
    //
    // Оба порта можно переопределить переменными MSV_CLIENT_PORT и
    // MSV_SERVER_PORT. Это нужно для прогонов проверок на отдельной тестовой
    // базе: основные порты заняты контейнерами с живыми данными заказчика.
    port: Number(process.env.MSV_CLIENT_PORT ?? 5300),
    // Явный IPv4: по умолчанию Vite занимает только [::1], и браузер,
    // который резолвит localhost в 127.0.0.1, до него не достучится.
    host: '127.0.0.1',
    // Занятый порт — ошибка, а не молчаливый шаг на соседний: иначе прогон
    // проверок ушёл бы не в тот клиент.
    strictPort: true,
    // Прокси на сервер: клиент ходит на относительный /api, поэтому куки
    // остаются same-origin и в разработке не нужен обход CORS.
    proxy: {
      '/api': {
        target: `http://localhost:${process.env.MSV_SERVER_PORT ?? 3200}`,
        changeOrigin: false,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
});
