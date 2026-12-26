/* Local synthetic executable: proves kill-on-network-syscall survives exec.
 * It never opens a socket, even if the gate were accidentally absent. */
#define _GNU_SOURCE
#include <linux/seccomp.h>
#include <string.h>
#include <sys/prctl.h>
#include <sys/syscall.h>
#include <unistd.h>
int main(int argc,char **argv){
    if(argc!=5||strcmp(argv[1],"run")||strcmp(argv[2],"-test")||
       strcmp(argv[3],"-config")||argv[4][0]!='/')return 64;
    if(prctl(PR_GET_NO_NEW_PRIVS,0,0,0,0)!=1||
       prctl(PR_GET_SECCOMP,0,0,0,0)!=SECCOMP_MODE_FILTER)return 78;
    (void)syscall(__NR_socket,-1L,-1L,-1L);
    return 99;
}
