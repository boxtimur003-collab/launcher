/* Test-only Linux x86_64 gate. No privileged operations or network setup.
 * The only external executable path is an already verified local Xray;
 * argv is fixed to documented config test mode. */
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <linux/audit.h>
#include <linux/filter.h>
#include <linux/seccomp.h>
#include <stddef.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/prctl.h>
#include <sys/stat.h>
#include <sys/sysmacros.h>
#include <sys/syscall.h>
#include <unistd.h>

#if !defined(__x86_64__) || defined(__ILP32__)
#error "This gate supports Linux x86_64 only"
#endif

#define DENY(n) BPF_JUMP(BPF_JMP|BPF_JEQ|BPF_K, __NR_##n, 0, 1), \
                BPF_STMT(BPF_RET|BPF_K, SECCOMP_RET_KILL_PROCESS)
static const struct sock_filter rules[] = {
    BPF_STMT(BPF_LD|BPF_W|BPF_ABS, offsetof(struct seccomp_data, arch)),
    BPF_JUMP(BPF_JMP|BPF_JEQ|BPF_K, AUDIT_ARCH_X86_64, 1, 0),
    BPF_STMT(BPF_RET|BPF_K, SECCOMP_RET_KILL_PROCESS),
    BPF_STMT(BPF_LD|BPF_W|BPF_ABS, offsetof(struct seccomp_data, nr)),
    /* x32 ABI uses the same audit arch; deny every x32 syscall. */
    BPF_JUMP(BPF_JMP|BPF_JSET|BPF_K, 0x40000000U, 0, 1),
    BPF_STMT(BPF_RET|BPF_K, SECCOMP_RET_KILL_PROCESS),
    DENY(socket), DENY(socketpair), DENY(connect), DENY(bind), DENY(listen),
    DENY(accept), DENY(accept4), DENY(sendto), DENY(sendmsg), DENY(sendmmsg),
    DENY(recvfrom), DENY(recvmsg), DENY(recvmmsg), DENY(shutdown),
    DENY(getsockname), DENY(getpeername), DENY(setsockopt), DENY(getsockopt),
    DENY(io_uring_setup), DENY(io_uring_enter), DENY(io_uring_register),
    /* No alternative fd import, process injection, or namespace/eBPF path. */
    DENY(pidfd_getfd), DENY(ptrace), DENY(process_vm_writev),
    DENY(process_vm_readv), DENY(bpf), DENY(setns), DENY(unshare),
    DENY(open_by_handle_at), DENY(mount), DENY(umount2),
    BPF_STMT(BPF_RET|BPF_K, SECCOMP_RET_ALLOW),
};
#undef DENY

static int setup(void) {
    if (getuid() == 0 || geteuid() == 0) return 0;
    for (int i=0; i<3; ++i) {
        struct stat st;
        if (fstat(i,&st) != 0 ||
            !(S_ISREG(st.st_mode) || S_ISFIFO(st.st_mode) ||
              (i == 0 && S_ISCHR(st.st_mode) && major(st.st_rdev)==1 && minor(st.st_rdev)==3))) return 0;
    }
    /* Fail rather than guess or leave inherited descriptors open. */
    if (syscall(__NR_close_range, 3U, UINT_MAX, 0U) != 0) return 0;
    struct sock_fprog prog = {
        .len = (unsigned short)(sizeof(rules)/sizeof(rules[0])),
        .filter = (struct sock_filter *)rules
    };
    if (prctl(PR_SET_NO_NEW_PRIVS,1,0,0,0) != 0 ||
        prctl(PR_GET_NO_NEW_PRIVS,0,0,0,0) != 1 ||
        prctl(PR_SET_SECCOMP,SECCOMP_MODE_FILTER,&prog) != 0 ||
        prctl(PR_GET_SECCOMP,0,0,0,0) != SECCOMP_MODE_FILTER) return 0;
    return 1;
}

#define PROBE(n) if (strcmp(name,#n)==0) { \
    /* Every argument is invalid, even if a filter were absent. */ \
    (void)syscall(__NR_##n,-1L,-1L,-1L,-1L,-1L,-1L); return 99; }
static int blocked_probe(const char *name) {
    PROBE(socket) PROBE(socketpair) PROBE(connect) PROBE(bind) PROBE(listen)
    PROBE(accept) PROBE(accept4) PROBE(sendto) PROBE(sendmsg) PROBE(sendmmsg)
    PROBE(recvfrom) PROBE(recvmsg) PROBE(recvmmsg) PROBE(shutdown)
    PROBE(getsockname) PROBE(getpeername) PROBE(setsockopt) PROBE(getsockopt)
    PROBE(io_uring_setup) PROBE(io_uring_enter) PROBE(io_uring_register)
    PROBE(pidfd_getfd) PROBE(ptrace) PROBE(process_vm_writev)
    PROBE(process_vm_readv) PROBE(bpf) PROBE(setns) PROBE(unshare)
    PROBE(open_by_handle_at) PROBE(mount) PROBE(umount2)
    if (strcmp(name,"x32")==0) {(void)syscall(0x40000000UL|__NR_getpid);return 99;}
    return 64;
}
#undef PROBE

int main(int argc,char **argv) {
    if (!setup()) {fputs("DENY_NET_SETUP_FAILED\n",stderr);return 78;}
    if (argc==3 && strcmp(argv[1],"--probe")==0) return blocked_probe(argv[2]);
    if (argc==3 && strcmp(argv[1],"--probe-fd")==0) {
        char *end=NULL;long fd=strtol(argv[2],&end,10);
        if (!end||*end||fd<3||fd>INT_MAX) return 64;
        errno=0;
        return fcntl((int)fd,F_GETFD)==-1&&errno==EBADF?0:99;
    }
    if (argc==2 && strcmp(argv[1],"--probe-ready")==0) return 0;
    if (argc!=4 || strcmp(argv[1],"--check")!=0 || argv[2][0]!='/' || argv[3][0]!='/') return 64;
    /* No alternate mode, injection, URI, shell, or extra argument accepted. */
    char *const command[]={argv[2],"run","-test","-config",argv[3],NULL};
    char *const env[]={"PATH=/usr/bin:/bin","LANG=C","LC_ALL=C","HOME=/nonexistent",NULL};
    execve(argv[2],command,env);
    fputs("DENY_NET_EXEC_FAILED\n",stderr);return 79;
}
