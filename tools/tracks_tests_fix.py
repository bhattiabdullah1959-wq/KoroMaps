#!/usr/bin/env python3
"""Tests for route road groups and the 4WD track check."""
import base64
import gzip
import subprocess
import sys

# gzip + base64 of the git patch.
PATCH = (
    "H4sIAB3vMGsC/81Ya3PbuBX97l9xP+ysqEqmST2sh+N02812J1MrzsRpdzoaTQKRkMSaAlWCsjd1/d97AJAUxYfidLozO2NLInBx"
    "cHFx7ot+sFrR+fk6SIhdeGHARXKRcJnIi9Weh7b6aSeSls1zZ4Hw+a80XPUvJ/2lbbt8OLlcjcl1nMvB4Oz8/PwU8lmn0zmJ/sMP"
    "dN5zuyPq6E88rvbCS4JIkExiFqw3yYdon3Drfjslsd8uedympzMi8iIhE9rx+A1fx5zTNbmu+6nfc+gPNGPJxvYiaVkyYXEydxfZ"
    "4Pu3bbogd+y0rw4gXPhTuhHrG5YAZm7WOAvq0JYnMZdYke/TpQxyUUDwoij2A8FwrAxpvsixumoHiJ8TxTzZx4Keiiu65AeQEx6f"
    "TdMd/8yTR86FdVjehtQ+Zsoyd1NyurSCMo/sy0w/yB3n/k2wDRLsP18UB+52TKSDIRM8f6Tnq7PO70mhLsUR838MmZRHStLzGZ0V"
    "aaH3vBVWrIjx15wXXWJhJNbFgV0cePzwqJg3pQ/cw0lfgV6BWHfTyde4rCd6PxlOzSJ6bk/pzmwFvvmNfiTYQ7DWYk3eVJVIfcrr"
    "Tcb+uG/b3PHGPWd0wqdqMGo8q0ZK+Vd/2L2kDj6P/Uub73Zl7aJAJAXapnc120nlUw7soD3wA5f7MDG+R5X7LY8ebtXMHN+0Ih7V"
    "XLcWzq78hM1Bxii+bzT48XRqbWfguD1vbNuXlxNn7J2KYGWAOlOXRJSdhxNlZ3z2h8rQaspqMWNn+NkuiqFrsuHGTBRq6xGOt5fK"
    "58LoEStoFcQSHvYYJBstnIagvVC2gbF4nNj8X3sWWqso3jJYOr8Ja76AV7beRQndi+hRtFSQe1YfZ51mbdQ10BrjO4pWxB94/EXF"
    "Xp54GwoEwVe0bwkfIWK7DARU1yCSttEDVxBb43mtLlltun4NjnSywMiKgdUdDOzJZReMHNnjxdVBatkkNZoUxbyK2KROzG8UO9p0"
    "HbPdBiLLfRD6P6sHa26IiShmDRDE5qxLS/jDE22QiDA6pRbuIvDBg4CFOK+n6FsahcW7BRwXOEtIlnAQZbYs/lLAyEZK63tY7yHW"
    "ltYn4EFwDJAPZQiLduG4MY6q783SB8eNAtQIpKyK7q34aMDnfPeTplpsHzurvWU7JFd92/IwB/bNW9tARDHUam1ZINS3F4Uh9xIM"
    "HimURAkLlVIl7Hlls5CLNbzhnNyFnUSzks46r7OltAzgOQDz9NWmV4QL+CwVDvYFuTXnHzdRyI05pvTdk175TA8Svwurnz8bfeFo"
    "ZIU8oQDqOlf4ekUNSmKy02kbDyi5a+WcwcJexdF21lW410CmP+J/WjVIkB8d1uQMfqnOYwoRibPwWLshgizMGgmu0rNsGd2fDwYP"
    "+brMAa+GAxArXtM/I+3y6cK/B6zAn7litQ9iPpdBzKoiDmDvlMJAMpNlA64Qp2s4pU1T4FAZU1niWv0qW81ZVA9mNPj++2xlu4lL"
    "mawyOqyfihee9KS+PpSJ2bR+TjnXym9E2f0erqRivSTEZTJcadUbrYH9r65pAFTBEQKW0V4VL2Rojaitswrb8jSOs1jljXjNfb2H"
    "vp2zPCGBIYghJu57TAikiyUnPw4euKAl8+4fWQz+HKJ5XuZqxp2K6E0ltZYbH+Sac7vKPFI2pfbj2TSz9wc+H2EDu+cP2ehkb1Ja"
    "X5PYSxIqr7uTgWpQzNeLOpSaksmYJU3m13S/RUcCPZ2rl/cytx/e/vz23Tc2M+mixm4mB23uT6YZiuljTnQHBbHT7UG0Win6/RbN"
    "y+9Q29+qs1E8GTsvbFTAVe9eDh79Jt+qCKTuNbrsrXxXuddgNHC4e8K9qhA1HlYV0k42GKvqWX0NnWL5LDeoVFEs7JH2TKpjpCHI"
    "iyOETknMhLJAkgplXrQXCRIWUxMb9m/EMh3KKuWzt+HevY2KwA+8RJUpIWdxtWQ26iLCwp/0jtl+eI6V96M0XodQA0UChgZD8rVr"
    "SR2FCxrVlceolJKNi3vkwot8bs1NpHSGaah0hiDP8dhoMlwc1VEao1fBcKsQ7imEfhWhRgu3SQs/YOtI6ILuGKWXgfRykF4/AxmX"
    "QFjCAOBzBfAx44m1Cn6Fn/OsPJ8bq3VVPgT6jze3dz+96ZKT9ZVmHjPQdZTN03/oL7d/+/Dplzefbt/d/KMiDpUc/VeFy47WsOGi"
    "XTyCZhXOoKgmpU4D5iCWOpytXQp2MIbIEmJmmH42sCiXBoasmosz1Bc9HO2z8YI0qH/3VBTJKteXEb6u4tc4v7BYoM6QZqmq7heH"
    "eqLUUmoHWaFMix5l7qLJBpPrDZ6XiLLKRWUShOEpl9CCZRKVDdVrGEAj+E2Emqvdsns95gcy4v/vYt1vP8DJq9sLuQ8Stgx5q54p"
    "yy/oaH0+HyzoNdjigNif12qEBmXGHERPsMZEQZQRtkCZCQ0+qncV2gCtGkqY21/qrhiXrzrBuiB9dShcszcOyGKMwshDJMkW1JLl"
    "4oI+Zi8vYpiDuCq1dZ7UoFoDhADaksRdbVSVHCS2XmS0U8hhJFWqEOoFiDaOXehPtVQ9E0eTyWRYvbtJJSp+jX+pmseBpUy9tE99"
    "n75T/opLFN9xmAbhmqy8AJmmfTniYdqpa5vOn0g3L7rEQZczpZ6jSHNow56LuJGYqSv9mjdoxbtGC8vs266hmEFLQxfiarPI/xS8"
    "zNo8ehXOoM7/rYcwNit7XQpmG0bN4HSucbqUYrnPlQRrXS6TOeHvoP+faBdwFIFQT7tZ+uZO9cOW8gC22+H24FKqodeOpyQybyoQ"
    "PQN4oSEOVNEn1GRxj8kyzbgF1lQsZXY75LJLbadSMjuWMlY6amP1W2tsTpKvtygu8zJfnRTUTJEQTpQtVFss/LqWVuUajXVncGZ6"
    "nVWqw3IvawzspgU7HNNP3zylCoTo7NWbJl8f5b9DgfmVlxsAAA=="
)

patch = gzip.decompress(base64.b64decode(PATCH))
res = subprocess.run(["git", "apply", "--whitespace=nowarn", "-"], input=patch)
if res.returncode != 0:
    sys.exit(res.returncode)
print("applied")
