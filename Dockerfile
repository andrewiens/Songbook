FROM nextcloud:35-apache@sha256:8b59ac6b521409e84ae084429f1cc9e4b381aa39d836ac38f7a03e9fb913fd9f
COPY songbook.tar.gz /tmp/songbook.tar.gz
RUN mkdir -p /usr/src/nextcloud/custom_apps \
 && tar -xzf /tmp/songbook.tar.gz -C /usr/src/nextcloud/custom_apps \
 && chown -R www-data:www-data /usr/src/nextcloud/custom_apps \
 && rm /tmp/songbook.tar.gz \
 && a2enmod ssl rewrite
COPY apache-ssl.conf /etc/apache2/sites-enabled/songbook-ssl.conf
