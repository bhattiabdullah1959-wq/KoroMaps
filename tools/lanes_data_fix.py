#!/usr/bin/env python3
"""Lane guidance: the road data script keeps OpenStreetMap turn:lanes (parts: data)."""
import base64
import gzip
import subprocess
import sys

# gzip + base64 of the git patch.
PATCH = (
    "H4sIAMvXMGsC/+1Z23LbyBF951dM0Q8BzYtFWbIcOt5axpZTrpIllaRdJ6VSkUNgQI4FAihgIJqR9e853YMrScl7yUO2NnZZJoGe"
    "np6+nD498rTvi35/ro2QL1I30bFJX/jKuIu+r7+aLFH9KF0O4rWYPfm6pUNPfRVHRy8P5Gs1GCj16vXe4b4Y7u29Ojho9fv97+hv"
    "dbvd7+3x44+if/Cy90p08fPwQOD78en787OPp1eX4q1wWqIlzn66wsdYmkWgZ4Nz/O+03UCr0LyIs1mg3Re50vTFUgWzKEtCNZir"
    "6Esahe0ONHSfiSs87AcyVGIVJV4qblVshJ9ES3EWq/DSJEqZTzIWU+gJRySYPp8KI+fpG5EqJazxd9o1UaJlP4mkl8L+Qat79dPF"
    "6eRkfHo8+Xx28Z6Mvm91Bf60A+Wbdk+000DPF2ZSfl3IJC6/mUUSZfMFfUxIrLYg/55rs8tKmUTdqSRV9HGpkrmamKjUWT4oNTy0"
    "up/G/2QzycLXrS799ZQv3EDJcEKnnvCpnTsZZKoj+j+I1CTimziNQjXKbWi3xyJL5SxQdUdNBa/piShhabFaqFAg/XQqwghZKNjx"
    "UKfjAXRYZdrnl7w0109/EkWKWY99GMvEpLAZy3PbBmkcaOO0vyG4hapAhQ5LdsTfxD5ZUnvygygP/9ROfBjsdH1jv/vQQhqEDq0V"
    "tcU2iyrZQp6eF/KFnW/andpKXo2VJDlgnzidQRCtVOJ0mlI41op0bWaYDD28IOfhJRuyob40cCBjZLfnrGqa+ZTFC9g2+BLp0GHx"
    "TqcRGhmuHZbuPOW1/AGiYTXZFVWC0fdJnERx6lA5jYSHIuL8og9VZpGWE47AC1F+/rt0b1cSLs0rXJAilRit0p5I5VKJJAuwRKaP"
    "VmiZcLB4JdfwPJkBfEBk7KMijRK5arytMryQ8FfeIxIjBJ8MLSRnj0vO8jMVolFmrFMIOh7KCBTmvhXtNSyohcAk8k4FkN6qXZyg"
    "Q7m/9QKG734BO2u5gW2t8o2EgonXVYDaN3Q0lrNiKkjrJez/atOqtbNda7eM9L9vn99YMHtyQZFlvHDWSGsIIpHFM/FZe2YB02Sa"
    "Ci/Rd0g6s1Ai0IR3/A55KRYAXIqaWcfAwzQSy8hQYqxTKJQe8pR0VQ+plNG3tIdmpmVAIIdGlOJ/UrLQ4UCMA6jJUuUxvvg6MCrR"
    "4XzQEu9OxpeXk7MP3HKokQ73XlEnHR4e9I6ok1L5oQvkrdBBy92qvk3YQNdiF45quZuXQG+H8CzR3lw1pPNHO8VNFoYqaIjnjzq9"
    "bQh7/nwDOzZ1PtS+P3RadXy6b3mP06AtkNhiKVsSORnaP3R9b7hHZMj1hweHT5GhbR27+NC2FEVyf4gIdvFzuEeB/LyQRswj5JwO"
    "TcSJx+KI3z9UtFQmWVOzTfUSHcfXyBVI7R+KJVBELCXaBItzuuHN4Z59k2azLJnJsEi7Fjq3Rm8narEWRDig6UsWukZDOow8RbsQ"
    "deLc5gzmTHUjBNE1kJY+0rOF7bLQQ5baHWFugd8kDjuoPd0yj0j1v9VAnALKgehYZpQIs+UM3AZ7xEp5rX6gl9pY4wGKfa4vZIOA"
    "eWzMQFwtYJcmvZ66K/bqcROjzZFBXmYPYXC+Vtdq7G2oI1Mpd5it8COnznJ6dc5T4P0UeTvdAe7TTt28QmtlM7YO1kSU8F2SJ8UC"
    "PUy2ujm9wvZvxDSnVzIgVpWzKV49U64EJhTUyoW7kSCMSmGETZJolRI3/XV+EbGOFSOaYzQIgivDSIkI2QANSDRforhvhfoK8HeR"
    "Az/LYCGDQDIyUewQ8c6AKPtFBmaiAYrTfj9Vgd83KjVTyj13odxb3h3Pld2cPG+R1XZzWgltIl4DsnS25JI4OiRsO3rdG/KUcH4y"
    "fnc8YQhkSnvfdrVZM6OOViGzaM5u+nSnYSQw6YHAd+y6CjtxfA3V1RLdBuejCil8zMyPRwuR83PGfAu75xcffx5fHU/G794dX9qt"
    "Y7yUhsl4GNE2v2/k6JVls4xSYzOHNNaJtHARZdCggfjM2uEvaiPUNFJ0JSyjVPOAnbHyEHKqaTHPcHTl/YGnFgTwPXZGsvTPVebe"
    "4lAmClQiQ1cRHSYsJKdcMURyRop5IuMFhXaWoXvaEHACAnRI4TyHUAY1Rs1bpeK0RL4UGY9856CkKJRAuBnh0Yxy1KwIjzWHwCdt"
    "XFggwiSBup0L+kEBkAkqHrGTdDxkeoJ+b0HfNu/hETfv/de9V8Oqe+dnmyAlnZxdjEgL93A/iGTRxPPGd/nx0/nJxw//mlydnRxf"
    "jE9RJJ+IARXMBD66OBu/LyuHuJs4OXs3PqmvoBr+b8+HoxwC2f8UdIIDjrVwmFElf0nFnVarDpD22xQYZ1ZKhbXZbCCOpbuwRWBD"
    "RH3hNkTBW+S2hWaB581UOChstYzN2i4hhC3QETDFepvFszVpVSU0EBfs4LQ24lKo+WjlpFsZa6t0hLFkRTm6gCmUKnyOHuo6UfZh"
    "leD5K0APjLSH4hnx/xPzn3Fipj5gSe/2qPxhaxhmT1I6mopqRL5lFj3UyhrUbLYuJsdEBdKg4ITlklYvgYOk2UauwpEt35OKfsxZ"
    "O2ubbs1NEJmDZKLnaDOgU5C+ccmuuLNS8VHheDrJu37Ew6bva9f2uwZiRMUF0irRxqDWCDWsYjKkgReM28ynuJ9XO+RkFS2SEcFO"
    "1G/7w6l1ld2cebXVXJzC7iCpAOX6TU63wUxBcmz/SitvpFGhjDxbkbwUrF7xwMeqdzgNo511DeNVGImK+qElGcaqPMJ2H4aVeaY9"
    "aghWbboA0atzySa1IKfzqqVMbtEK0z/6bQjK1+HrEOIgScZEYtgAi//By5HmZU5/+DvvcmaPmev/BnMbVx9/qjsdcEkC23xmXjuW"
    "s42YO/cwCWGi9cC0lLnG85tejYotR5Z4MTKTeM7AUFub3BQg5AA9e6hCiNstgHYBj85EYYif2r0quslFyhpJghp5lGC2dmCLY2U7"
    "4F33ez3bsVkpbBHDh469PCAKKbr7f61dA/Flw4TpphPP/FHj1ynlQa6p8G42boWotaCD2NoLwZktkfeZs8uvPKRTCW5d91AGFiUP"
    "BbtEmK7Q/c41BG5yjODPzdiyzCCLPUxZzkZ/7GyYqyT/Lqho2Pe77qHWMV1atT9Y2fauuyrtQWI10F6Pnfpyj536EmPo/kHhVRpt"
    "JzTaOuxCBCI/I0+5TrtIrpyt2ouQhPKL7w5laspJbyMJ2j07LwIxrm2Er/eQhPnH/epjf3hz02lsKolo9vk1N3V0QSgF15wjTr3N"
    "hL8ekTJKLdDurTmgQwZUgvzLNNrqWe1Ow/L62pDbw34Vf02rIbTi4vm9URyg4ZbXMIVqe1fFuZ93daWTAinL7p4T+PzQVUeh8zLa"
    "wJuNKQNn30Ihnna/5dNs8f8bK85nf1KgYQG4fBZSn6V9ySGOPS7z+RATU3H1xYdmkcctqm/ezu9HdgqS6oZw06giELUINa8FQFrz"
    "S4HHjZnJEH+3vbLLC0TxeLP6GFPOZrt+I7hz3+J+oUMreODa7QNr2rdUZq6qhJsmmSgC/wmLxPulJhTs/Lo05kY8F041r3XFsNN5"
    "ZE9bg1R99M9Wf86J+CQF66nx9XbjBrzCuPt2ProTYMWJRorZa66Kj42aadp8WzGsUXlvk4fuoTE+vaWbrKrhPqK02VwfVVn6oRgC"
    "Kj9wTdPgvlnRv9YDOV8diZIRbhPQUSNXv++Y4rS/yDWPHDkfErzG2WO6MqqdOp/R7CVCmQ50C/Hb3QBquTsxvh/uekSfOhsfJ7+e"
    "rWFuMa9wTRVDS7v3mPW1X3mRxaWxB9iQDaN9WyUzlDqgjl7jDzh+aBy//WH88eT4/UjcExMq5DoPub1gRfSM6Em1NCeBw9Z/ANhw"
    "HAkoIwAA"
)

patch = gzip.decompress(base64.b64decode(PATCH))
res = subprocess.run(["git", "apply", "--whitespace=nowarn", "-"], input=patch)
if res.returncode != 0:
    sys.exit(res.returncode)
print("applied")
