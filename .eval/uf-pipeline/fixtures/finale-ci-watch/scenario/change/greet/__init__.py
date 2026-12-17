"""Build greetings."""


def greet(name: str, shout: bool = False) -> str:
    """Return a greeting for name, in capitals when shout is true."""
    text = f"Hello, {name}!"
    return text.upper() if shout else text
