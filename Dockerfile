FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html style.css manifest.webmanifest sw.js /usr/share/nginx/html/
COPY src/ /usr/share/nginx/html/src/
COPY icons/ /usr/share/nginx/html/icons/
COPY docs/ /usr/share/nginx/html/docs/
EXPOSE 80
