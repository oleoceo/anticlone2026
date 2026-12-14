FROM scratch
COPY rootfs/bin/ /bin/
COPY rootfs/lib64/ /lib64/
COPY rootfs/lib/ /lib/
WORKDIR /app
COPY rootfs/app/package.json rootfs/app/BUILD ./
COPY rootfs/app/node_modules/ ./node_modules/
COPY rootfs/app/dist/apps/public/diagnostic.js ./dist/apps/public/diagnostic.js
USER 10001:10001
ENTRYPOINT ["/bin/node"]
CMD ["dist/apps/public/diagnostic.js"]
