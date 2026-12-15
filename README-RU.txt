HOLOSOUL MVP 0.1

ЗАПУСК
1. Установи Node.js 20 LTS или новее: https://nodejs.org/
2. Распакуй папку HOLOSOUL в удобное место.
3. Запусти START-HOLOSOUL.ps1 (если Windows блокирует скрипт, открой PowerShell в папке и выполни: powershell -ExecutionPolicy Bypass -File .\START-HOLOSOUL.ps1).
4. Открой Studio: http://localhost:5173/
5. Экран персонажа: http://localhost:5173/display

ИИ
Локально: установи Ollama, скачай модель (например: ollama pull llama3.2), запусти Ollama. В Studio оставь адрес http://localhost:11434 и модель llama3.2.
Облако: выбери OpenAI-compatible API, введи базовый URL (например https://api.openai.com/v1), название модели и API key.

АВАТАР
Поддерживается VRM (0.x / 1.0). Для первого запуска загрузи VRM-файл в Studio.

ТЕЛЕФОН
Компьютер и Android должны быть в одной Wi-Fi сети. Узнай IP компьютера командой ipconfig и открой на телефоне http://АДРЕС_IPV4:5173/display.

ВАЖНО: это рабочий технический MVP, не финальный продукт. Уже реализованы загрузка VRM, отдельные Studio и чёрный Display, подключение Ollama/OpenAI-compatible API, чат, голосовой ввод через Web Speech API и озвучивание браузером. Движение пока процедурное (idle/walk/wander), а не полноценная система навигации по комнате. Для Pepper's Ghost позже добавим отдельные настройки зеркалирования, ориентации и масштаба. API сейчас рассчитан на локальную сеть; не выставляй его в интернет без авторизации и HTTPS.
