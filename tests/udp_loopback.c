// Optional development check. Use only on an isolated test host.
// Sends synthetic reports to the IPv4 loopback broadcast address only.
#include "../source/udp.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <poll.h>

static void require(int ok, const char *where) {
    if (!ok) { perror(where); exit(1); }
}
int main(void) {
    int rx = wx_open(50222);
    require(rx >= 0, "open port 50222");
    int tx = socket(AF_INET, SOCK_DGRAM, 0);
    require(tx >= 0, "open sender");
    int one = 1;
    require(!setsockopt(tx, SOL_SOCKET, SO_BROADCAST, &one, sizeof one), "broadcast");
    struct sockaddr_in addr = {0};
#ifdef __APPLE__
    addr.sin_len = sizeof addr;
#endif
    addr.sin_family = AF_INET;
    addr.sin_port = htons(50222);
    addr.sin_addr.s_addr = inet_addr("127.255.255.255");
    char buf[WX_PACKET_LIMIT+1], ip[INET_ADDRSTRLEN];
    require(wx_read(rx,buf,ip) < 0 && (errno == EAGAIN || errno == EWOULDBLOCK), "nonblocking");
    for (int i=0; i<6; ++i) {
        int b = i == 1 || i >= 3;
        int n = snprintf(buf,sizeof buf,"{\"type\":\"obs_st\",\"serial_number\":\"ST-0000000%d\","
            "\"hub_sn\":\"HB-00000009\",\"obs\":[[%d,0,1,%d,0,3,1010,%d,45,0,0,0,0,0,0,0,2.5,1]]}",
            b+1,1800000000+i*60,b?30:i+3,b?40:20+i);
        require(sendto(tx,buf,n,0,(struct sockaddr *)&addr,sizeof addr)==n,"send");
        struct pollfd p = {rx,POLLIN,0};
        require(poll(&p,1,2000)>0,"receive timeout");
        require(wx_read(rx,buf,ip)==n,"read size");
        printf("%s %s\n",ip,buf);
    }
    close(tx);
    close(rx);
    return 0;
}
