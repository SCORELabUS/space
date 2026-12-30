# The official nginx image already includes curl, envsubst and /bin/sh.
FROM nginx:1.27.3-alpine@sha256:814a8e88df978ade80e584cc5b333144b9372a8e3c98872d07137dbf3b44d0e4

COPY nginx.conf.template /etc/nginx/templates/nginx.conf.template
COPY --chmod=755 entrypoint.sh /entrypoint.sh
WORKDIR /usr/src/app
ENTRYPOINT ["/entrypoint.sh"]
