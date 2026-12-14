#ifndef TEMPEST_UDP_H
#define TEMPEST_UDP_H
#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <unistd.h>

#define WX_PACKET_LIMIT 16384
static int wx_open(unsigned short port) {
    int sock = socket(AF_INET, SOCK_DGRAM, 0);
    if (sock < 0) return -1;
    int one = 1;
    struct sockaddr_in addr = {0};
#ifdef __APPLE__
    addr.sin_len = sizeof addr;
#endif
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = htonl(INADDR_ANY);
    addr.sin_port = htons(port);
    if (setsockopt(sock, SOL_SOCKET, SO_REUSEADDR, &one, sizeof one) < 0 ||
#ifdef SO_REUSEPORT
        setsockopt(sock, SOL_SOCKET, SO_REUSEPORT, &one, sizeof one) < 0 ||
#endif
        fcntl(sock, F_SETFL, O_NONBLOCK) < 0 ||
        bind(sock, (struct sockaddr *)&addr, sizeof addr) < 0) {
        int saved = errno;
        close(sock);
        errno = saved;
        return -1;
    }
    return sock;
}
// Positive count for data, zero for an ignored datagram, -1 for errno.
static ssize_t wx_read(int sock, char *bytes, char *ip) {
    struct sockaddr_in from = {0};
    socklen_t size = sizeof from;
    ssize_t n = recvfrom(sock, bytes, WX_PACKET_LIMIT + 1, 0, (struct sockaddr *)&from, &size);
    if (n <= 0) return n;
    if (n > WX_PACKET_LIMIT || !inet_ntop(AF_INET, &from.sin_addr, ip, INET_ADDRSTRLEN)) return 0;
    bytes[n] = '\0';
    return n;
}
#endif
