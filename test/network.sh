# The ICE stacks skip loopback candidates. Give both processes a local address
# in a private namespace with no external route.
set -eu
ip link set lo up
ip link add rtc0 type dummy
ip addr add 192.0.2.1/32 dev rtc0
ip link set rtc0 up
exec "$@"
