FROM scratch
COPY rootfs/ /
WORKDIR /app
USER 10001:10001
ENTRYPOINT ["/bin/node"]
CMD ["dist/apps/lab/start.js"]
