@echo off

cd /d D:\Apps\streaming-app

call .\venv\Scripts\activate.bat

set MEDIA_ROOT=D:\Media

uvicorn backend.app.main:app --host 0.0.0.0 --port 8000

pause