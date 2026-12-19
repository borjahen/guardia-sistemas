/**
 * Comandos de Linux que este simulador no incluye: los internos de bash, los de los paquetes básicos de Ubuntu 24.04
 * y otros habituales. Sirve para no decir «no existe» de algo que sí existe.
 */
export const EN_LINUX = new Set((
  ". /editor /etc/alternatives/editor /etc/alternatives/vi /vi : [ [[ ]] a2dissite a2enconf a2enmod a2ensite ab accessdb add-shell addgroup addpart adduser agetty alias ansible apache2 " +
  "apache2ctl apachectl apropos apt apt-cache apt-cdrom apt-config apt-get apt-key apt-mark arch arp arpd at awk b2sum badblocks base32 base64 basename basenc bash bat bc bg bind blkdiscard " +
  "blkid blkzone blockdev break bridge builtin bunzip2 busctl bzcat bzcmp bzdiff bzegrep bzexe bzfgrep bzgrep bzip2 bzip2recover bzless bzmore cal caller captoinfo case cat catman cd certbot " +
  "chage chattr chcon chcpu chfn chgpasswd chgrp chmem chmod choom chown chpasswd chroot chrt chsh cksum clear cmp col colcrt colrm column comm command compgen complete compopt composer " +
  "continue coproc coredumpctl cp cpgr cpio cppw crond crontab csplit csvtool ctrlaltdel ctstat curl cut cvtsudoers date dcb dd debugfs declare delgroup delpart deluser delv depmod devlink df " +
  "dialog diff diff3 dig dir dircolors dirname dirs disown dmesg dnf dnsdomainname docker domainname dos2unix dpkg dpkg-deb dpkg-divert dpkg-maintscript-helper dpkg-query dpkg-realpath " +
  "dpkg-reconfigure dpkg-split dpkg-statoverride dpkg-trigger dstat du dumpe2fs e2freefrag e2fsck e2image e2label e2mmpstatus e2scrub e2scrub_all e2undo e4crypt e4defrag echo ed editor egrep " +
  "emacs enable env ethtool eval exec exit expand expiry export expr factor fail2ban-client faillog fallocate false fc fdisk fg fgrep file filefrag find findfs findmnt fish flock fmt fold for " +
  "free fsck fsck.cramfs fsck.ext2 fsck.ext3 fsck.ext4 fsck.minix fsfreeze fstrim function fuser gawk gawkbug gcc genl getent getfacl getopt getopts getty git glances gpasswd gpg grep groupadd " +
  "groupdel groupmems groupmod groups grpck grpconv grpunconv gunzip gzexe gzip hardlink hash hd head help helpztags hexdump history host hostid hostname hostnamectl htop i386 iconv id if " +
  "ifconfig iftop info infocmp infotocap init inotifywait insmod install installkernel ionice iostat iotop ip ip6tables ipcmk ipcrm ipcs iptables iptables-save ischroot isosize iw jobs join " +
  "journalctl journald jq kernel-install kill killall kmod kubectl last lastb lastlog ldattach less lessecho lessfile lesskey lesspipe let lexgrog link linux32 linux64 ln lnstat local locale " +
  "localectl locate logger login loginctl logname logout logrotate look losetup ls lsattr lsb_release lsblk lscpu lsipc lslocks lslogins lsmem lsmod lsns lsof lspci lsusb lvm lvs lzmainfo mail " +
  "mailq make man man-recode mandb manpath mapfile mariadb mawk mc mcookie md5sum md5sum.textutils mdadm mdig mesg mkdir mke2fs mkfifo mkfs mkfs.bfs mkfs.cramfs mkfs.ext2 mkfs.ext3 mkfs.ext4 " +
  "mkfs.minix mklost+found mknod mkswap mktemp modinfo modprobe more mount mountpoint mtr mutt mv mysql mysqladmin mysqld mysqldump namei nano nc ncdu netcat nethogs netplan netstat networkctl " +
  "newgrp newusers nft nginx-debug nice nisdomainname nl nmap nmcli node nohup nologin npm nproc nsenter nslookup nstat nsupdate numfmt nvm od openssl parted partx passwd paste patch pathchk " +
  "peekfd perl perl5.38.2 pgrep php-fpm php-fpm8.3 php8.3 phpdismod phpenmod pidof pidwait ping ping4 ping6 pinky pip pip3 pivot_root pkexec pkill pmap podman popd postfix poweroff pr printenv printf " +
  "prlimit prtstat ps pslog pstree pstree.x11 ptx pushd pv pvs pwck pwconv pwd pwdx pwunconv py3clean py3compile py3versions python python3 rar rdma read readarray readlink readonly readprofile " +
  "realpath reboot red redis-cli remove-shell rename.ul renice reset resize2fs resizepart resolvectl return rev rg rgrep rm rmdir rmmod rmt-tar rnano route routel rpm rrsync rsync rsync-ssl " +
  "rtacct rtcwake rtmon rtstat run-parts runcon runuser savelog scp screen script sdiff sed select sendmail seq set setarch setfacl setpriv setsid setterm sftp sg sh sha1sum sha224sum sha256sum " +
  "sha384sum sha512sum shadowconfig shift shopt shred shuf shutdown skill slabtop sleep slogin smartctl snap snice socat sort source split ss ssh ssh-add ssh-agent ssh-argv0 ssh-copy-id " +
  "ssh-keygen ssh-keyscan sshfs start-stop-daemon stat stdbuf strace strings stty su sudo sudo_logsrvd sudo_sendlog sudoedit sudoreplay sulogin sum suspend swaplabel swapoff swapon switch_root " +
  "sync sysctl systemctl systemd systemd-ac-power systemd-analyze systemd-ask-password systemd-cat systemd-cgls systemd-cgtop systemd-confext systemd-creds systemd-cryptenroll " +
  "systemd-cryptsetup systemd-delta systemd-detect-virt systemd-escape systemd-firstboot systemd-id128 systemd-inhibit systemd-machine-id-setup systemd-mount systemd-notify systemd-path " +
  "systemd-repart systemd-run systemd-socket-activate systemd-stdio-bridge systemd-sysext systemd-sysusers systemd-tmpfiles systemd-tty-ask-password-agent systemd-umount tabs tac tail tar " +
  "tarcat taskset tc tcpdump tee telnet tempfile test tic time timedatectl timeout times tipc tldr tload tmux toe top touch tput tr traceroute trap tree true truncate tset tsort tty tune2fs " +
  "type typeset tzselect uclampset ufw ul ulimit umask umount unalias uname unattended-upgrade uncompress unexpand uniq unlink unset unshare until unxz unzip update-alternatives update-rc.d " +
  "update-shells uptime useradd userdel usermod users utmpdump vagrant varlinkctl varnishadm vdir vdpa view vigr vimdiff vipw visudo vmstat w wait wall watch wc wdctl wget whatis whereis " +
  "which.debianutils while whiptail who whoami wipefs wp write x86_64 xargs xxd xz xzcat xzcmp xzdiff xzegrep xzfgrep xzgrep xzless xzmore yes ypdomainname yum zcat zcmp zdiff zegrep zfgrep " +
  "zforce zgrep zip zless zmore znew zramctl zsh "
).trim().split(" "));

/** Servicios que trae cualquier Ubuntu 24.04 y que este simulador no incluye. */
export const UNIDADES_EN_LINUX = new Set("systemd-resolved systemd-networkd systemd-timesyncd systemd-journald systemd-logind systemd-udevd dbus rsyslog ufw apparmor snapd unattended-upgrades polkit multipathd networkd-dispatcher atd logrotate certbot apt-daily".split(" "));
