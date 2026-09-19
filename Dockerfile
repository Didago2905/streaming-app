# Imagen base ligera de Python
FROM python:3.11-slim

# Directorio de trabajo dentro del contenedor
WORKDIR /app
ENV PYTHONPATH=/app/backend


# Copiar todo el proyecto al contenedor
COPY . .

# Instalar dependencias necesarias
RUN pip install --no-cache-dir fastapi uvicorn

# Exponer el puerto del servidor
EXPOSE 8000

# Comando para ejecutar el servidor
CMD ["uvicorn", "backend.app.main:app", "--host", "0.0.0.0", "--port", "8000"]

