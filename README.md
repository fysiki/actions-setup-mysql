# actions-setup-mysql

This action sets up a MySQL database for use in actions by:

- download a version of MySQL or MariaDB
- start mysqld

## Motivation

- GitHub-Hosted Runners have MySQL Server, but only Linux.
- GitHub Actions supports Docker services, and there is the official [MySQL image](https://hub.docker.com/_/mysql). But it works on only Linux.
- Some utils for MySQL (such as [MySQL::Partition](https://metacpan.org/pod/MySQL::Partition), [App::Prove::Plugin::MySQLPool](https://metacpan.org/pod/App::Prove::Plugin::MySQLPool), [Test::mysqld](https://metacpan.org/pod/Test::mysqld)) requires MySQL installed on the local host.

## Usage

```yaml
steps:
  - uses: actions/checkout@v4
  - uses: shogo82148/actions-setup-mysql@v1
    with:
      mysql-version: "8.4"
  - run: mysql -uroot -e 'SELECT version()'
```

## Configuration

### `mysql-version`

The version of MySQL or MariaDB.

Available Versions are:

- MySQL
  - `26.10` (latest)
  - `26.7`
  - `9.7` (LTS)
  - `8.4` (LTS)
  - `8.0`
- MariaDB
  - `12.3` (latest)
  - `11.8` (LTS)
  - `11.4` (LTS)
  - `10.11` (LTS)

### `distribution`

The distribution. The valid values are `mysql` or `mariadb`.
The default value is `mysql`.

You can use `mysql-` and `mariadb-` prefixes in `mysql-version` instead of the `distribution` input.
For example, the following two workflows install MariaDB 12.3.

```yaml
- uses: shogo82148/actions-setup-mysql@v1
  with:
    distribution: "mariadb"
    mysql-version: "12.3"
```

```yaml
- uses: shogo82148/actions-setup-mysql@v1
  with:
    mysql-version: "mariadb-12.3"
```

### `auto-start`

If it is `true`, the action starts the MySQL server.
If it is `false`, the action doesn't start the MySQL sever.
You need to execute the `mysqld` command yourself.

The default value is `true`.

### `my-cnf`

`my.cnf` settings for mysqld.
It uses the same syntax as `my.cnf`.

Example:

```yaml
- uses: shogo82148/actions-setup-mysql@v1
  with:
    mysql-version: "8.4"
    my-cnf: |
      innodb_log_file_size=256MB
      innodb_buffer_pool_size=512MB
      max_allowed_packet=16MB
      max_connections=50
      local_infile=1
```

### `root-password`

The password for the root user.

### `user`

The name of the new user.

### `password`

The password for the new user.

## Outputs

### `base-dir`

The directory under which the mysql database is being created.

It contains:

- `etc/my.cnf`
- `tmp/mysqld.log`
- `tmp/mysqld.pid`
- `tmp/mysql.sock`
- `var`: The default path of `datadir`
- `var/ca.pem`: The root certificate of the certification authority for SSL/TLS
- `var/server-cert.pem`: The server certificate for SSL/TLS
- `var/server-key.pem`: The server key for SSL/TLS

Here are some examples:

```yaml
- id: setup-mysql
  uses: shogo82148/actions-setup-mysql@v1
  with:
    mysql-version: "8.4"

- name: connect via unix domain socket
  run: mysql -uroot \
    --protocol=SOCKET \
    --socket=${{ steps.setup-mysql.outputs.base-dir }}/tmp/mysql.sock
    -e 'SELECT version()'

- name: configure the root certificate for connecting via SSL/TLS.
  run: mysql -uroot \
    --ssl --ssl-mode=REQUIRED \
    --ssl-ca=${{ steps.setup-mysql.outputs.base-dir }}/var/ca.pem \
    -e 'SELECT version()'
```

## Environment Values

### `MYSQL_HOME`

The path to the directory in which the server-specific my.cnf file resides.

### `LIBMYSQL_PLUGIN_DIR`

Directory in which to look for client plugins.

## FizzUp fork: Debian 13 x64

This fork adds MySQL 8.4.9 on Debian 13/x64, using Oracle's official
Linux generic glibc 2.28 minimal archive. It does not rebuild MySQL.
Other platforms keep the upstream catalogue and defaults.

Preinstall the Debian packages `xz-utils openssl libaio1t64 libnuma1 libncurses6`.
The runner must have a writable toolcache. The action does not invoke sudo or
install system packages. Debian 12/14, ARM and MariaDB on Debian are not covered
by this addition.

```yaml
- uses: fysiki/actions-setup-mysql@v1
  with:
    mysql-version: "8.4"
    bind-address: "127.0.0.1"
    my-cnf: |
      mysqlx=0
```

`bind-address` controls the classic protocol only. `mysqlx=0` disables the
separate MySQL X listener for this CI example. The upstream default bind address
(`*`) is preserved for existing callers; local-only CI must opt in explicitly.
Do not use an empty root password on a network-exposed instance.

The Debian catalogue is maintained separately in `versions/mysql-debian.json`
so the upstream catalogue update script cannot remove it. Only 8.4.9 is currently
listed for Debian; `8.4` selects it rather than dynamically fetching newer fixes.
Updates require adding a verified official archive and digest to that catalogue,
rebuilding `dist`, and requalifying on Debian.

Archive provenance: Oracle PGP signature verified with primary fingerprint
`BCA43417C3B485DD128EC6D4B7B3B788A8D3785C`; SHA-256
`d0142fc30e04bae7f15a46567238adf8956acccd35c5bca6e448322644536e3d`.
Archive: <https://cdn.mysql.com/archives/mysql-8.4/mysql-8.4.9-linux-glibc2.28-x86_64-minimal.tar.xz>
(signature at the same URL with `.asc` appended).

The toolcache namespace is `mysql-debian-13`, isolated from upstream binaries.
A `lib/private/libaio.so.1` alias points to Debian's `libaio.so.1t64` on x86_64;
no system symlink or linker configuration is changed. Oracle does not bundle an
OpenSSL CLI in this archive, so this fork uses the system OpenSSL CLI on Linux
when the bundled CLI is absent. Initialization and post-action cleanup remain
the upstream implementation.

Prepared for qualification, not yet validated on a Debian runner.
